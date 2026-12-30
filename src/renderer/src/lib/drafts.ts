// Unsent composer text per conversation, kept across chat switches and restarts (this computer only).
const KEY = 'raven:drafts'

export function getDrafts(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} }
}

export function saveDraft(channelId: string, html: string) {
  const all = getDrafts()
  if ((all[channelId] ?? '') === html) return
  if (html) all[channelId] = html
  else delete all[channelId]
  localStorage.setItem(KEY, JSON.stringify(all))
  window.dispatchEvent(new Event('raven:drafts'))
}
