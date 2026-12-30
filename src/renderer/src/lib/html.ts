import DOMPurify from 'dompurify'
import { trimEmpty } from './format'

let highlightUser = '' // set per sanitize() call; the hook below can't take arguments

// Links open in the system browser (main process denies the window and calls shell.openExternal).
// Mentions of the current user get a "me" class for the yellow highlight.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
  if (highlightUser && node.tagName === 'SPAN' && node.getAttribute('data-type') === 'userMention' && node.getAttribute('data-id') === highlightUser) {
    node.classList.add('me')
  }
})

export function sanitize(html: string, me = '') {
  highlightUser = me
  try { return DOMPurify.sanitize(trimEmpty(html), { ADD_ATTR: ['target'] }) } finally { highlightUser = '' }
}

// Notes may hold their own local images (raven-note://), which the default URI rules would strip.
export const sanitizeNote = (html: string) => DOMPurify.sanitize(html, { ADD_ATTR: ['target'], ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|raven-note:)/i })

export const stripTags = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''

// Message HTML → plain text, one line per block (for copy and previews).
export function htmlToText(html: string) {
  const body = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html').body
  const blocks = [...body.children]
  return (blocks.length ? blocks.map((b) => b.textContent ?? '').join('\n') : body.textContent ?? '').trim()
}
