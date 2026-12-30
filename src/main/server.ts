// Which Raven server (Frappe site) the app talks to. Picked on the sign-in screen and saved in the app's data
// folder; a build can preset one with MAIN_VITE_DEFAULT_SERVER (see .env.example).
import { app, session } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { CONFIG } from './config'
import { extractCsrf, extractSiteName, extractTimeZone, normaliseServerUrl } from './frappe'

// site: the Frappe site name, which is also the socket.io namespace. tz: the site's time zone (server timestamps).
type Saved = { url: string; site?: string; tz?: string }
const file = () => join(app.getPath('userData'), 'server.json')
let saved: Saved | null | undefined

function current(): Saved | null {
  if (saved === undefined) {
    try { saved = JSON.parse(readFileSync(file(), 'utf8')) } catch { saved = null }
    if (!saved?.url && CONFIG.DEFAULT_SERVER) saved = { url: normaliseServerUrl(CONFIG.DEFAULT_SERVER) ?? '' }
  }
  return saved?.url ? saved : null
}
function save(s: Saved) {
  saved = s
  try { writeFileSync(file(), JSON.stringify(s)) } catch (e) { console.error('[server] could not save', e) }
}

export const serverUrl = () => current()?.url ?? ''
export const serverTimeZone = () => current()?.tz ?? ''

// The /raven page carries the site name and time zone; remember them whenever we read that page.
export function rememberSiteName(html: string) {
  const s = current(), site = extractSiteName(html) ?? s?.site, tz = extractTimeZone(html) ?? s?.tz
  if (s && (s.site !== site || s.tz !== tz)) save({ ...s, site, tz })
}

export async function siteName(): Promise<string> {
  const s = current()
  if (!s) return ''
  if (!s.site) rememberSiteName(await (await session.fromPartition(CONFIG.SESSION_PARTITION).fetch(s.url + CONFIG.RAVEN_PAGE)).text())
  return current()?.site ?? ''
}

// Check the address really is a Raven server, then switch to it. Switching signs out of the previous one.
export async function setServer(input: string): Promise<string> {
  const url = normaliseServerUrl(input)
  if (!url) throw new Error('Enter your workspace address, like erp.your-company.com')
  let html = ''
  try { html = await (await session.fromPartition(CONFIG.SESSION_PARTITION).fetch(url + CONFIG.RAVEN_PAGE, { signal: AbortSignal.timeout(15_000) })).text() }
  catch { throw new Error(`Couldn’t reach ${url.replace(/^https?:\/\//, '')}. Check the address and your internet.`) }
  const site = extractSiteName(html)
  if (!site || !extractCsrf(html)) throw new Error('Raven wasn’t found at that address. Check it with your admin.')
  if (url !== serverUrl()) await session.fromPartition(CONFIG.SESSION_PARTITION).clearStorageData({ storages: ['cookies'] })
  save({ url, site, tz: extractTimeZone(html) ?? undefined })
  return url
}
