// Pure helpers for Frappe responses (no Electron imports, so they are unit-testable).

export function extractCsrf(html: string): string | null {
  return html.match(/csrf_token\s*=\s*["']([a-f0-9]+)["']/)?.[1] ?? null
}

// `_server_messages` is a JSON string of JSON strings.
export function serverError(j: any, status: number): string {
  try {
    const msgs = JSON.parse(j._server_messages).map((m: string) => JSON.parse(m).message)
    if (msgs.length) return msgs.join('\n').replace(/<[^>]+>/g, '')
  } catch {}
  return (typeof j?.message === 'string' && j.message) || j?.exception || `HTTP ${status}`
}

// The Frappe site name (socket.io namespace), from the boot JSON on the /raven page: "sitename":"erp.example.com".
export function extractSiteName(html: string): string | null {
  return html.match(/sitename\\?"\s*:\s*\\?"([^"\\]+)/)?.[1] ?? null
}

// The site's system time zone from the same boot JSON: "time_zone":{"system":"Asia/Karachi",…}.
export function extractTimeZone(html: string): string | null {
  return html.match(/time_zone\\?"\s*:\s*\{\s*\\?"system\\?"\s*:\s*\\?"([^"\\]+)/)?.[1] ?? null
}

// What someone types as their workspace address → the site's origin. "erp.example.com/raven" → "https://erp.example.com".
// http:// is kept only when typed (e.g. a local bench at http://localhost:8000). Returns null if it isn't a web address.
export function normaliseServerUrl(input: string): string | null {
  const s = input.trim()
  if (!s) return null
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`)
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') || u.hostname === 'localhost' ? u.origin : null
  } catch { return null }
}
