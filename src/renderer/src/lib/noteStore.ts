// Personal notes, kept on this computer only (localStorage). HTML from the rich editor, sanitised when shown.
export type Note = {
  id: string; title: string; html: string; pinned?: boolean; created: number; updated: number; from?: string
  color?: string // key of NOTE_COLORS
  remindAt?: number // ms; fired once, by the app (this computer only)
  reminded?: boolean
}
export const NOTE_COLORS: Record<string, string> = { yellow: '#f5c518', green: '#2eb67d', blue: '#1d9bd1', pink: '#e01e5a', purple: '#8b5cf6', orange: '#f2711c' }
const KEY = 'raven:notes'

export function getNotes(): Note[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] }
}
function save(all: Note[]) {
  localStorage.setItem(KEY, JSON.stringify(all))
  window.dispatchEvent(new Event('raven:notes'))
}
export function addNote(n: Partial<Note> = {}): Note {
  const note: Note = { id: crypto.randomUUID(), title: '', html: '', created: Date.now(), updated: Date.now(), ...n }
  save([note, ...getNotes()])
  return note
}
export function updateNote(id: string, patch: Partial<Note>) {
  const meta = ['pinned', 'color', 'remindAt', 'reminded'].some((k) => k in patch) // not an edit: keep 'Edited' time
  save(getNotes().map((n) => (n.id === id ? { ...n, ...patch, updated: meta ? n.updated : Date.now() } : n)))
}
export function deleteNote(id: string) { save(getNotes().filter((n) => n.id !== id)) }
// Pinned first, then most recently edited.
export const sortNotes = (all: Note[]) => [...all].sort((a, b) => +!!b.pinned - +!!a.pinned || b.updated - a.updated)
export const noteText = (html: string) => new DOMParser().parseFromString(html.replace(/<\/(p|h[1-6]|li|blockquote|pre)>|<br\s*\/?>/gi, '$& '), 'text/html').body.textContent?.replace(/\s+/g, ' ').trim() ?? ''
export const noteTitle = (n: Note) => n.title.trim() || noteText(n.html).slice(0, 60) || 'Untitled note'
