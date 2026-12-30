// Privacy blur: per-chat switch (header) or every chat (Preferences). This computer only.
import { getPrefs } from './prefs'
const KEY = 'raven:blur'

export const blurredChats = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] } }
export const isBlurred = (channelId: string) => !!getPrefs().blurAll || blurredChats().includes(channelId)
// Names too (sidebar, header, senders) when the chat is blurred and the 'Also blur names' tick is on.
export const isNameBlurred = (channelId: string) => !!getPrefs().blurNames && isBlurred(channelId)
export function toggleBlur(channelId: string) {
  const all = blurredChats()
  localStorage.setItem(KEY, JSON.stringify(all.includes(channelId) ? all.filter((x) => x !== channelId) : [...all, channelId]))
  window.dispatchEvent(new Event('raven:blur'))
}
