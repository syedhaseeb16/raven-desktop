// Server timestamps are wall time in the site's time zone with no offset, e.g. "2026-12-07 10:21:33.123456".
// The zone comes from the server (see setServerTimeZone); until it's known, this computer's zone is used.
let fmt = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'medium' })
export function setServerTimeZone(tz?: string) {
  try { fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: tz || undefined, dateStyle: 'short', timeStyle: 'medium' }) } catch {} // unknown zone: keep the current one
}
// Wall time in the server zone for an instant → "YYYY-MM-DD HH:MM:SS".
export const toServer = (d: Date) => fmt.format(d).replace(/[^\d: -]/g, '').slice(0, 19)
// How far the server zone is ahead of UTC at an instant (whole seconds; zones never use fractions).
const offset = (t: number) => { const s = Math.floor(t / 1000) * 1000; return Date.parse(toServer(new Date(s)).replace(' ', 'T') + 'Z') - s }
export function parseServer(s: string) {
  const wall = Date.parse(s.replace(' ', 'T').slice(0, 23) + 'Z')
  return new Date(wall - offset(wall - offset(wall))) // twice, so times next to a DST change land right
}

// "Now" in the same format, so optimistic messages sort correctly next to server ones.
export const nowServer = () => toServer(new Date())

export const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function fmtDay(d: Date) {
  const today = new Date()
  const y = new Date(today)
  y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Composer plain text → the <p> HTML Raven's TipTap editor produces.
export const textToHtml = (text: string) => text.trim().split('\n').map((l) => `<p>${escape(l)}</p>`).join('')

export type Mention = { id: string; label: string }
const reEscape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const MENTION = (m: Mention, label: string) =>
  `<span class="mention" data-type="userMention" data-id="${escape(m.id).replace(/"/g, '&quot;')}" data-label="${label.replace(/"/g, '&quot;')}">@${label}</span>`

// One line of already-escaped text → inline HTML. Links and mentions become placeholder tokens first, so
// bold/italic never touch URLs (underscores!) or names, and nothing is processed twice.
function inline(escaped: string, mentionRe: RegExp | null, byLabel: Map<string, Mention>) {
  const tokens: string[] = []
  const keep = (html: string) => `\u0000${tokens.push(html) - 1}\u0000`
  let t = escaped
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)"<]+)\)/g, (_, text, url) => keep(`<a href="${url}">${text}</a>`))
    .replace(/https?:\/\/[^\s"<\u0000]+/g, (url) => {
      const trail = url.match(/[.,!?:;)]+$/)?.[0] ?? '' // "see https://x.pk." → link without the period
      const clean = url.slice(0, url.length - trail.length)
      return keep(`<a href="${clean}">${clean}</a>`) + trail
    })
  if (mentionRe) t = t.replace(mentionRe, (_, label: string) => keep(MENTION(byLabel.get(label)!, label)))
  t = t
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_([^_\s][^_\n]*?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~?([^~\n]+?)~~?/g, '<s>$1</s>')
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[+i])
}

// Composer text (light markdown) + picked mentions → the HTML Raven stores.
// Mentions use Raven's span[data-type="userMention"][data-id] (raven_message.py extract_mentions), longest label first.
export function formatToHtml(text: string, mentions: Mention[] = []) {
  const byLabel = new Map(mentions.map((m) => [escape(m.label), m]))
  const mentionRe = byLabel.size
    ? new RegExp(`@(${[...byLabel.keys()].sort((a, b) => b.length - a.length).map(reEscape).join('|')})`, 'g')
    : null
  // Inline code is protected: split on `...` and only format the parts outside it.
  const line = (l: string) =>
    escape(l).split(/(`[^`\n]+`)/).map((part, i) => (i % 2 ? `<code>${part.slice(1, -1)}</code>` : inline(part, mentionRe, byLabel))).join('')

  const out: string[] = []
  const lines = text.trim().split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith('```')) {
      const code: string[] = []
      const first = lines[i].trim().slice(3)
      if (first.endsWith('```') && first.length > 3) { out.push(`<pre><code>${escape(first.slice(0, -3))}</code></pre>`); continue }
      if (first) code.push(first)
      while (++i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i])
      out.push(`<pre><code>${escape(code.join('\n'))}</code></pre>`)
    } else if (/^>\s?/.test(lines[i])) {
      const quote: string[] = []
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++) quote.push(`<p>${line(lines[i].replace(/^>\s?/, ''))}</p>`)
      i--
      out.push(`<blockquote>${quote.join('')}</blockquote>`)
    } else {
      out.push(`<p>${line(lines[i])}</p>`)
    }
  }
  return out.join('')
}

/** @deprecated name kept for callers: same as formatToHtml. */
export const mentionsToHtml = formatToHtml

// Empty paragraphs (<p></p>, <p><br></p>, <p>&nbsp;</p>) that other clients leave around a message.
const EMPTY_P = String.raw`<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>`
export const trimEmpty = (html: string) => html
  .replace(new RegExp(`^(?:\\s*${EMPTY_P})+|(?:${EMPTY_P}\\s*)+$`, 'g'), '') // none at the start or end
  .replace(new RegExp(`(?:${EMPTY_P}\\s*){2,}`, 'g'), '<p></p>') // at most one blank line inside
