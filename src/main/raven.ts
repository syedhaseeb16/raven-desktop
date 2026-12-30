// All HTTP to Raven happens here, in the main process: no CORS, sid stays HttpOnly.
import { net, session } from 'electron'
import { CONFIG } from './config'
import { extractCsrf, serverError } from './frappe'
import { rememberSiteName, serverUrl } from './server'

let csrf = ''
const ses = () => session.fromPartition(CONFIG.SESSION_PARTITION)

export class AuthError extends Error {}

function base() {
  const url = serverUrl()
  if (!url) throw new AuthError('AUTH') // no workspace chosen yet: same as signed out
  return url
}

async function request(path: string, init: RequestInit = {}) {
  // credentials:'include' makes Electron's fetch read and store cookies in the session
  const r = await ses().fetch(base() + path, {
    credentials: 'include',
    ...init,
    headers: { Accept: 'application/json', ...init.headers }
  })
  const text = await r.text()
  let j: any
  try {
    j = JSON.parse(text)
  } catch {
    throw new Error(`Server returned non-JSON (HTTP ${r.status}). Is the site behind a browser check such as Cloudflare?`)
  }
  return { r, j }
}

// Multipart POST through net.request, which (unlike fetch) reports upload progress. Same cookies as fetch.
async function postWithProgress(path: string, fd: FormData, onProgress?: (fraction: number) => void) {
  const encoded = new Request('https://encode.invalid', { method: 'POST', body: fd }) // multipart body + boundary
  const contentType = encoded.headers.get('content-type') ?? ''
  const body = Buffer.from(await encoded.arrayBuffer())
  return new Promise<{ r: { ok: boolean; status: number }; j: any }>((resolve, reject) => {
    const req = net.request({ method: 'POST', url: base() + path, session: ses(), useSessionCookies: true })
    req.setHeader('Content-Type', contentType)
    req.setHeader('Accept', 'application/json')
    req.setHeader('X-Frappe-CSRF-Token', csrf)
    const timer = onProgress ? setInterval(() => {
      const p = req.getUploadProgress()
      if (p.started && p.total) onProgress(p.current / p.total)
    }, 150) : undefined
    req.on('response', (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        clearInterval(timer)
        try { resolve({ r: { ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode }, j: JSON.parse(Buffer.concat(chunks).toString()) }) }
        catch { reject(new Error(`Server returned non-JSON (HTTP ${res.statusCode}). Is the site behind a browser check such as Cloudflare?`)) }
      })
    })
    req.on('error', (e) => { clearInterval(timer); reject(e) })
    req.end(body)
  })
}

async function refreshCsrf() {
  const r = await ses().fetch(base() + CONFIG.RAVEN_PAGE, { credentials: 'include' })
  const html = await r.text()
  csrf = extractCsrf(html) ?? ''
  rememberSiteName(html)
  if (!csrf) console.warn('[raven] csrf_token not found on', CONFIG.RAVEN_PAGE)
}

export async function call<T = any>(method: string, args: Record<string, any> = {}, verb: 'GET' | 'POST' = 'GET', retried = false): Promise<T> {
  let path = `/api/method/${method}`
  const init: RequestInit = { method: verb }
  if (verb === 'GET') {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(args)) if (v !== undefined) q.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
    if ([...q].length) path += `?${q}`
  } else {
    init.headers = { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': csrf }
    init.body = JSON.stringify(args)
  }
  const { r, j } = await request(path, init)
  if (j.exc_type === 'CSRFTokenError' && !retried) {
    await refreshCsrf()
    return call(method, args, verb, true)
  }
  if (r.status === 401 || (r.status === 403 && method !== 'frappe.auth.get_logged_user' && (await sessionGone()))) throw new AuthError('AUTH')
  if (r.status === 403 && method === 'frappe.auth.get_logged_user') throw new AuthError('AUTH')
  if (!r.ok) throw new Error(serverError(j, r.status))
  return j.message as T
}

// A 403 can mean "not permitted" or "logged out" (expired sessions act as Guest). Ask the server which.
async function sessionGone() {
  try {
    const { r, j } = await request('/api/method/frappe.auth.get_logged_user')
    return !r.ok || j.message === 'Guest'
  } catch {
    return false // network trouble is not a logout
  }
}

export type LoginResult = { ok: true; user: any } | { ok: false; otp: { tmp_id: string; prompt: string } }

// Pass otp + tmp_id on the second step when 2FA is enabled.
export async function login(usr: string, pwd: string, otp?: string, tmp_id?: string): Promise<LoginResult> {
  const body = otp ? { otp, tmp_id } : { usr, pwd }
  const { r, j } = await request('/api/method/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  if (!r.ok) throw new Error(serverError(j, r.status))
  if (j.verification && j.tmp_id) {
    return { ok: false, otp: { tmp_id: j.tmp_id, prompt: j.verification.prompt || `Enter the code from ${j.verification.method}` } }
  }
  await refreshCsrf()
  return { ok: true, user: await call('raven.api.raven_users.get_current_raven_user') }
}

// Startup check: returns the Raven user, or null when not logged in.
export async function currentSession() {
  try {
    const email = await call<string>('frappe.auth.get_logged_user')
    if (!email || email === 'Guest') return null
    await refreshCsrf()
    return await call('raven.api.raven_users.get_current_raven_user')
  } catch (e) {
    if (e instanceof AuthError) return null
    throw e
  }
}

// Step 1 of sending files: upload privately, then reference file_url in send_message_with_attachments.
export type Attach = { doctype: 'Raven User'; docname: string; fieldname: 'user_image' }

export async function upload(name: string, type: string, bytes: ArrayBuffer, attach?: Attach, onProgress?: (fraction: number) => void, retried = false): Promise<{ file_url: string; file_size: number }> {
  if (bytes.byteLength > CONFIG.MAX_FILE_SIZE) throw new Error(`${name} is larger than 25 MB`)
  const fd = new FormData()
  fd.append('file', new Blob([bytes], { type }), name)
  fd.append('is_private', '1')
  // Profile photo: attached to your Raven User, so every Raven user (who can read Raven User) may view the private
  // file. Public /files/ isn't served on this site (404), so public uploads can't be used.
  if (attach) for (const [k, v] of Object.entries(attach)) fd.append(k, v)
  // No doctype on purpose: with doctype=Raven Message, Frappe requires doctype-level write permission, which this
  // site's Raven User role lacks. Unattached, the File is owned by us (all send_message_with_attachments checks) and
  // Frappe's attach_files_to_document links it to the message on insert, so other members can open it.
  const { r, j } = await postWithProgress('/api/method/upload_file', fd, onProgress)
  if (j.exc_type === 'CSRFTokenError' && !retried) {
    await refreshCsrf()
    return upload(name, type, bytes, attach, onProgress, true)
  }
  if (!r.ok) {
    console.error('[raven] upload_file failed', r.status, j.exc_type, serverError(j, r.status), String(j.exception ?? '').slice(0, 300))
    if (r.status === 401 || (r.status === 403 && (await sessionGone()))) throw new AuthError('AUTH')
    throw new Error(`Upload failed: ${serverError(j, r.status)}`)
  }
  return { file_url: j.message.file_url, file_size: j.message.file_size ?? bytes.byteLength }
}

export async function logout() {
  try {
    await call('logout', {}, 'POST')
  } finally {
    csrf = ''
    await ses().clearStorageData({ storages: ['cookies'] })
  }
}
