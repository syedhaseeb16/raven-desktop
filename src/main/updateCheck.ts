// Update check (optional, see CONFIG.UPDATE_DOC): a plain-text document holds the latest version. The first x.y.z
// in it is that version; the first https:// link (optional) is where to download it; any other text is "what's new".
export type UpdateInfo = { version: string; link?: string; notes: string }

export function parseUpdateDoc(text: string): UpdateInfo | null {
  const t = text.replace(/^﻿/, '')
  const version = /\b(\d+\.\d+\.\d+)\b/.exec(t)?.[1]
  if (!version) return null
  const link = /https:\/\/[^\s<>"]+/.exec(t)?.[0]
  const notes = t.replace(version, '').replace(link ?? '\0', '').replace(/^\s*v(ersion)?[:\s]*/i, '').trim().slice(0, 600)
  return { version, link, notes }
}

// true when a is a higher x.y.z than b
export function isNewer(a: string, b: string) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0)
  return false
}
