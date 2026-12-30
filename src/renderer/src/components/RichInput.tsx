// WYSIWYG message editor (contenteditable): formatting shows as you type, paste keeps or renders formatting,
// and html() returns Raven-style message HTML (<p>, <strong>, <em>, <s>, <code>, <pre><code>, <blockquote>, lists, mention spans).
import { KeyboardEvent, Ref, useEffect, useImperativeHandle, useRef, useState } from 'react'
import DOMPurify from 'dompurify'
import { formatToHtml } from '../lib/format'

export type FormatKind = 'bold' | 'italic' | 'strike' | 'code' | 'codeblock' | 'quote' | 'link' | 'bullet' | 'numbered' | 'highlight' | 'h1' | 'h2' | 'h3'
export type RichHandle = {
  html(): string
  empty(): boolean
  clear(): void
  focus(): void
  insertText(text: string): void
  mention(id: string, label: string, kind?: 'user' | 'channel' | 'emoji' | 'text'): void // emoji/text: label is inserted as plain text
  format(kind: FormatKind, color?: string): void // color: highlighter colour key ('' removes)
  insertHtml(html: string): void
}

const ZWS = '​' // lets the caret sit just outside an inline code/bold element; stripped on html()
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const exec = (cmd: string, value?: string) => document.execCommand(cmd, false, value)
const PASTE_TAGS = ['p', 'div', 'br', 'b', 'strong', 'i', 'em', 's', 'strike', 'del', 'u', 'code', 'pre', 'blockquote', 'a', 'ul', 'ol', 'li', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
const RICH_HTML = /<(b|strong|i|em|s|strike|del|a|code|pre|blockquote|ul|ol|h\d)[\s>]/i
const INLINE_MD: Record<string, string> = { '*': 'strong', '**': 'strong', _: 'em', '~': 's', '`': 'code' }

function rename(root: Element, from: string, to: string) {
  root.querySelectorAll(from).forEach((el) => {
    const n = document.createElement(to)
    for (const a of el.attributes) if (a.name === 'href') n.setAttribute('href', a.value)
    n.append(...el.childNodes)
    el.replaceWith(n)
  })
}

// Notes keep their local images (raven-note://); any other <img> is dropped.
const NOTE_IMG = /^raven-note:\/\/img\//

// Normalise editor or pasted DOM into the message dialect, in place.
function normalise(root: HTMLElement, headings = false) {
  root.querySelectorAll('img').forEach((img) => NOTE_IMG.test(img.getAttribute('src') ?? '') || img.remove())
  root.querySelectorAll('*').forEach((el) => {
    const mention = el.tagName === 'SPAN' && /^(user|channel)Mention$/.test(el.getAttribute('data-type') ?? '')
    for (const a of [...el.attributes]) if (!(a.name === 'href' || (el.tagName === 'IMG' && (a.name === 'src' || a.name === 'width')) || (mention && /^(class|data-(type|id|label))$/.test(a.name)) || (el.tagName === 'MARK' && a.name === 'data-c'))) el.removeAttribute(a.name)
    if (mention) el.className = 'mention'
  })
  const flatten = headings ? 'h4,h5,h6' : 'h1,h2,h3,h4,h5,h6' // notes keep H1–H3; messages have no headings
  root.querySelectorAll(flatten).forEach((h) => { const s = document.createElement('strong'); s.append(...h.childNodes); h.replaceChildren(s) })
  for (const [f, t] of [['b', 'strong'], ['i', 'em'], ['strike', 's'], ['del', 's'], ['div', 'p'], [flatten, 'p']]) rename(root, f, t)
  root.querySelectorAll('span:not(.mention)').forEach((s) => s.replaceWith(...s.childNodes))
  root.querySelectorAll('pre').forEach((p) => { if (!p.querySelector('code')) { const c = document.createElement('code'); c.append(...p.childNodes); p.append(c) } })
}

// Bare URLs in text become links (not inside links or code).
function linkify(root: HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) if (!walker.currentNode.parentElement?.closest('a,code,pre')) nodes.push(walker.currentNode as Text)
  for (const t of nodes) {
    const parts = (t.textContent ?? '').split(/(https?:\/\/[^\s<]+)/)
    if (parts.length < 2) continue
    const frag = document.createDocumentFragment()
    parts.forEach((part, i) => {
      if (i % 2 === 0) return part && frag.append(part)
      const trail = part.match(/[.,!?:;)]+$/)?.[0] ?? '' // "see https://x.pk." → link without the period
      const url = part.slice(0, part.length - trail.length)
      const a = document.createElement('a')
      a.href = url
      a.textContent = url
      frag.append(a, trail)
    })
    t.replaceWith(frag)
  }
}

export function serialise(root: HTMLElement, headings = false) {
  const c = root.cloneNode(true) as HTMLElement
  normalise(c, headings)
  linkify(c)
  const walker = document.createTreeWalker(c, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const t = walker.currentNode
    t.textContent = t.textContent!.replaceAll(ZWS, '')
    if (!t.parentElement?.closest('pre')) t.textContent = t.textContent.replace(/\u00a0/g, ' ') // contenteditable types spaces as &nbsp;
  }
  // Top-level inline runs go into <p>, like the server's messages.
  let p: HTMLElement | null = null
  for (const n of [...c.childNodes]) {
    if (n instanceof Element && /^(P|PRE|BLOCKQUOTE|UL|OL|H[1-3])$/.test(n.tagName)) { p = null; continue }
    if (!p) { p = document.createElement('p'); c.insertBefore(p, n) }
    p.append(n)
  }
  const blank = (n: ChildNode | null) => n instanceof Element && !n.textContent?.trim() && !n.querySelector('.mention,img') && n.tagName !== 'IMG'
  while (blank(c.lastChild)) c.lastChild!.remove()
  while (blank(c.firstChild)) c.firstChild!.remove()
  c.querySelectorAll('p').forEach((el) => { while (el.lastChild?.nodeName === 'BR' && el.childNodes.length > 1) el.lastChild.remove() })
  return c.innerHTML
}

export default function RichInput({ ref, initialHtml = '', placeholder, label, autoFocus, onChange, onMentionQuery, onKeyDown, onEnter, onFiles, allowImages }: {
  ref?: Ref<RichHandle>
  initialHtml?: string
  placeholder?: string
  label: string
  autoFocus?: boolean
  onChange?: (empty: boolean) => void
  onMentionQuery?: (q: string | null) => void
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void
  onEnter?: () => void // omitted (notes): Enter is a plain new line
  onFiles?: (files: FileList) => void
  allowImages?: boolean // Notes: keeps note images and H1–H3 headings (messages have neither)
}) {
  const el = useRef<HTMLDivElement>(null)
  const saved = useRef<Range | null>(null) // last caret inside the editor, so toolbar / emoji / link insert where you were
  const [linking, setLinking] = useState<Range | null>(null)
  const [url, setUrl] = useState('')

  const isEmpty = () => !el.current!.textContent!.replaceAll(ZWS, '').trim() && !el.current!.querySelector('.mention')
  const changed = () => {
    const empty = isEmpty()
    el.current!.classList.toggle('empty', empty)
    onChange?.(empty)
    onMentionQuery?.(mentionQuery())
  }
  const caretText = () => {
    const s = getSelection()
    if (!s?.isCollapsed || s.anchorNode?.nodeType !== Node.TEXT_NODE || !el.current!.contains(s.anchorNode)) return null
    return { node: s.anchorNode as Text, offset: s.anchorOffset, before: s.anchorNode.textContent!.slice(0, s.anchorOffset) }
  }
  // '@ali' or '#gen': the trigger and what follows it at the caret, or null.
  const mentionQuery = () => caretText()?.before.match(/(?:^|[\s ])([@#][^\s@# ]{0,30}|:[a-z0-9_+-]{0,30}|!![a-z]{0,12})$/i)?.[1] ?? null
  const restore = () => {
    el.current!.focus()
    if (saved.current) { const s = getSelection()!; s.removeAllRanges(); s.addRange(saved.current) }
  }
  const select = (node: Node, start: number, end: number) => {
    const r = document.createRange()
    r.setStart(node, start)
    r.setEnd(node, end)
    const s = getSelection()!
    s.removeAllRanges()
    s.addRange(r)
  }
  const inside = (sel: string) => {
    const n = getSelection()?.anchorNode
    const hit = n && el.current!.contains(n) ? (n instanceof Element ? n : n.parentElement)?.closest(sel) : null
    return hit && el.current!.contains(hit) ? hit : null
  }

  useEffect(() => {
    exec('defaultParagraphSeparator', 'p')
    el.current!.innerHTML = initialHtml
    el.current!.querySelectorAll('.mention').forEach((m) => m.setAttribute('contenteditable', 'false')) // restored drafts: keep chips whole
    changed()
    if (autoFocus) {
      el.current!.focus()
      getSelection()?.selectAllChildren(el.current!)
      getSelection()?.collapseToEnd()
    }
    const track = () => {
      const s = getSelection()
      if (s?.rangeCount && el.current?.contains(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange()
    }
    document.addEventListener('selectionchange', track)
    return () => document.removeEventListener('selectionchange', track)
  }, [])

  function inlineCode() {
    const code = inside('code')
    if (code && !code.closest('pre')) { code.replaceWith(...code.childNodes); return }
    const s = getSelection()!
    if (!s.rangeCount) return
    const r = s.getRangeAt(0)
    const c = document.createElement('code')
    c.textContent = r.toString() || ZWS
    r.deleteContents()
    const after = document.createTextNode(ZWS)
    r.insertNode(after)
    r.insertNode(c)
    if (r.collapsed || c.textContent === ZWS) select(c.firstChild!, 1, 1) // empty: type inside the code
    else select(after, 1, 1)
  }

  function format(kind: FormatKind, color = 'yellow') {
    restore()
    if (kind === 'bold') exec('bold')
    else if (kind === 'italic') exec('italic')
    else if (kind === 'strike') exec('strikeThrough')
    else if (kind === 'quote') exec('formatBlock', inside('blockquote') ? 'p' : 'blockquote')
    else if (kind === 'codeblock') exec('formatBlock', inside('pre') ? 'p' : 'pre')
    else if (kind === 'code') inlineCode()
    else if (kind === 'bullet') exec('insertUnorderedList')
    else if (kind === 'numbered') exec('insertOrderedList')
    else if (kind === 'highlight') highlight(color)
    else if (kind === 'h1' || kind === 'h2' || kind === 'h3') exec('formatBlock', inside(kind) ? 'p' : kind)
    else if (kind === 'link') { setUrl(''); setLinking(saved.current?.cloneRange() ?? null); return }
    changed()
  }

  // Highlighter: wrap the selection in <mark data-c=colour>; inside a highlight, recolour it ('' or same colour removes it).
  function highlight(color: string) {
    const m = inside('mark')
    if (m) {
      if (!color || (m.getAttribute('data-c') ?? 'yellow') === color) m.replaceWith(...m.childNodes)
      else m.setAttribute('data-c', color)
      return
    }
    if (!color) return
    const s = getSelection()
    if (!s || s.isCollapsed || !s.rangeCount) return
    // DOM, not execCommand('insertHTML'): Chromium drops the <mark> when it re-inserts the fragment.
    const r = s.getRangeAt(0)
    const mark = document.createElement('mark')
    mark.setAttribute('data-c', color)
    mark.append(r.extractContents())
    r.insertNode(mark)
    s.removeAllRanges()
    const after = document.createRange()
    after.setStartAfter(mark)
    s.addRange(after) // caret after the highlight, so typing on isn't highlighted
  }

  function applyLink() {
    const href = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`
    setLinking(null)
    if (!url.trim()) return el.current!.focus()
    saved.current = linking
    restore()
    if (getSelection()!.isCollapsed) exec('insertHTML', `<a href="${esc(href)}">${esc(url.trim())}</a>${ZWS}`)
    else exec('createLink', href)
    changed()
  }

  // Slack-style markdown as you type: "> " quote, "```" code block, "- " / "1. " lists, *bold* _italic_ ~strike~ `code`.
  function autoFormat() {
    const c = caretText()
    if (!c || c.node.parentElement?.closest('code,pre')) return
    const line = c.before.replace(/ /g, ' ')
    const atLineStart = !c.node.previousSibling || c.node.previousSibling.nodeName === 'BR'
    const block: [string, () => void] | null =
      line === '> ' ? ['> ', () => exec('formatBlock', 'blockquote')]
      : line === '```' ? ['```', () => exec('formatBlock', 'pre')]
      : line === '- ' || line === '* ' ? [line, () => exec('insertUnorderedList')]
      : line === '1. ' ? [line, () => exec('insertOrderedList')]
      : allowImages && /^#{1,3} $/.test(line) ? [line, () => exec('formatBlock', `h${line.length - 1}`)] // notes: "# " … "### " headings
      : null
    if (block && atLineStart && !inside('li')) {
      select(c.node, 0, block[0].length)
      exec('delete')
      block[1]()
      return
    }
    const m = c.before.match(/(?:^|[\s (])(\*\*|\*|_|~|`)([^\s*_~`](?:[^*_~`\n]*[^\s*_~`])?)\1$/)
    if (!m) return
    const tag = INLINE_MD[m[1]]
    select(c.node, c.offset - m[2].length - m[1].length * 2, c.offset)
    exec('insertHTML', `<${tag}>${esc(m[2])}</${tag}>${ZWS}`)
  }

  useImperativeHandle(ref, () => ({
    html: () => serialise(el.current!, allowImages),
    empty: isEmpty,
    clear: () => { el.current!.innerHTML = ''; changed() },
    focus: () => restore(),
    insertText: (text) => { restore(); exec('insertText', text); changed() },
    mention: (id, label, kind = 'user') => {
      restore()
      const c = caretText()
      const q = c?.before.match(/(?:[@#:]|!!)([^\s@#:! ]*)$/)
      if (c && q) select(c.node, c.offset - q[0].length, c.offset)
      if (kind === 'emoji' || kind === 'text') { exec('insertText', label); return changed() }
      const [type, sign] = kind === 'channel' ? ['channelMention', '#'] : ['userMention', '@'] // Raven's tiptap mention types
      exec('insertHTML', `<span class="mention" data-type="${type}" data-id="${esc(id)}" data-label="${esc(label)}" contenteditable="false">${sign}${esc(label)}</span>&nbsp;`)
      changed()
    },
    format,
    insertHtml: (html) => { restore(); exec('insertHTML', html); changed() }
  }))

  function keyDown(e: KeyboardEvent<HTMLDivElement>) {
    if ((e.metaKey || e.ctrlKey) && !e.altKey) {
      const k = e.key.toLowerCase()
      const kind: FormatKind | null = k === 'b' ? 'bold' : k === 'i' ? 'italic' : k === 'x' && e.shiftKey ? 'strike' : k === 'e' ? 'code' : k === 'u' && e.shiftKey ? 'link' : null
      if (kind) { e.preventDefault(); return format(kind) }
    }
    onKeyDown?.(e)
    if (e.defaultPrevented) return
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    // Enter sends. ⌘/Ctrl+Enter sends from anywhere, including inside a bulleted/numbered list, where plain Enter
    // adds the next item (Enter on an empty item leaves the list).
    if (onEnter && (e.metaKey || e.ctrlKey)) { e.preventDefault(); return onEnter() }
    // Shift+Enter: a new line. Inside a list item it's a line break in the same item, with no new bullet.
    if (e.shiftKey) {
      if (inside('li')) { e.preventDefault(); exec('insertLineBreak'); changed() }
      return
    }
    if (onEnter && !inside('li')) { e.preventDefault(); onEnter() }
  }

  function paste(e: React.ClipboardEvent<HTMLDivElement>) {
    if (e.clipboardData.files.length && onFiles) { e.preventDefault(); return onFiles(e.clipboardData.files) }
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    const html = e.clipboardData.getData('text/html')
    if (inside('pre,code')) return exec('insertText', text)
    let out: string
    if (html && (RICH_HTML.test(html) || (allowImages && /<img[\s>]/i.test(html)))) {
      const box = document.createElement('div')
      box.append(DOMPurify.sanitize(html, allowImages
        ? { ALLOWED_TAGS: [...PASTE_TAGS, 'img'], ALLOWED_ATTR: ['href', 'src', 'class', 'data-type', 'data-id', 'data-label'], ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|raven-note:)/i, RETURN_DOM_FRAGMENT: true }
        : { ALLOWED_TAGS: PASTE_TAGS, ALLOWED_ATTR: ['href', 'class', 'data-type', 'data-id', 'data-label'], RETURN_DOM_FRAGMENT: true }) ?? "")
      normalise(box, allowImages)
      out = box.innerHTML
    } else out = formatToHtml(text) // plain text: render its markdown (**bold**, `code`, > quote, links…)
    if (!/<\/(p|h[1-3])>\s*<(p|pre|blockquote|ul|ol|h[1-3])/.test(out)) out = out.replace(/^<p>([\s\S]*)<\/p>$/, '$1') // one line: paste inline
    exec('insertHTML', out)
    changed()
  }

  return (
    <div className="rich-wrap">
      <div ref={el} className="rich msg-text" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label}
        data-placeholder={placeholder} onInput={(e) => { if ((e.nativeEvent as InputEvent).inputType === 'insertText') autoFormat(); changed() }}
        onKeyDown={keyDown} onPaste={paste} onBlur={() => setTimeout(() => onMentionQuery?.(null), 150)} />
      {linking && (
        <form className="link-pop" onSubmit={(e) => { e.preventDefault(); applyLink() }}>
          <input autoFocus placeholder="Paste or type a link" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Link URL"
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setLinking(null); restore() } }} />
          <button className="btn-save">Add</button>
        </form>
      )}
    </div>
  )
}
