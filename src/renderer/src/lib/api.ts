// Thin wrapper over the preload bridge: throws instead of returning { error }.
// Network trouble (the main process turns raw codes into "No connection…"; the rest are browser-side spellings).
export const NET_ERR = /No connection|ERR_INTERNET|ERR_NETWORK|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_TIMED_OUT|ERR_ADDRESS_UNREACHABLE|Failed to fetch|NetworkError|Network request failed/i

// Reads saved on this computer so Raven opens on the last screen when there's no internet (e.g. right after
// start-up). Served only when the network fails; cleared on sign-out.
const CACHED = new Set(['raven.api.raven_channel.get_all_channels', 'raven.api.raven_users.get_list', 'raven.api.workspaces.get_list',
  'raven.api.chat_stream.get_messages', 'raven.api.raven_message.get_unread_count_for_channels'])
const CACHE = 'raven:cache:'
export function clearCache() { Object.keys(localStorage).filter((k) => k.startsWith(CACHE)).forEach((k) => localStorage.removeItem(k)) }
function save(key: string, data: unknown) {
  const v = JSON.stringify(data)
  try { localStorage.setItem(key, v) } catch { clearCache(); try { localStorage.setItem(key, v) } catch {} } // full: start over
}

export async function api<T = any>(method: string, args?: Record<string, any>, verb?: 'GET' | 'POST'): Promise<T> {
  const key = CACHED.has(method) ? CACHE + method + JSON.stringify(args ?? {}) : ''
  const r = await window.raven.call(method, args, verb)
  if (r.error) {
    const saved = key && NET_ERR.test(r.error) ? localStorage.getItem(key) : null
    if (saved) return JSON.parse(saved)
    throw new Error(r.error)
  }
  if (key) save(key, r.data)
  return r.data
}

// Server file paths → authenticated protocol handled by the main process. External URLs aren't loaded (CSP).
export function fileUrl(path?: string | null): string | undefined {
  if (!path) return undefined
  if (path.startsWith('http')) {
    try { path = new URL(path).pathname } catch { return undefined } // main only proxies /files and /private/files on BASE_URL
  }
  return path.startsWith('/') ? `raven-file://host${path}` : undefined
}
