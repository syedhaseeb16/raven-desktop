// Notes: list (search, pin) on the left, rich editor on the right. Autosaves as you type; this computer only.
import { useEffect, useMemo, useRef, useState } from 'react'
import { sanitizeNote } from '../lib/html'
import Icon from './Icon'
import { kbd } from '../lib/keys'
import { addNote, deleteNote, getNotes, Note, NOTE_COLORS, noteText, noteTitle, sortNotes, updateNote } from '../lib/noteStore'
import { parseServer, toServer } from '../lib/format'
import { friendlyWhen, REMIND_PRESETS, WhenMenu } from './Reminders'
import RichInput, { FormatKind, RichHandle } from './RichInput'

const when = (t: number) => {
  const d = new Date(t)
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}
// Highlighter colours (kept in the note as <mark data-c=…>); matching CSS in styles.css.
const MARKERS: Record<string, string> = { yellow: '#fff176', green: '#b9f6ca', blue: '#b3e5fc', pink: '#f8bbd0', orange: '#ffcc80', purple: '#e1bee7' }
const TOOLS: [FormatKind, string, string, string][] = [ // kind, label, shortcut, tooltip
  ['h1', 'H1', '', 'Heading 1 (or type # )'], ['h2', 'H2', '', 'Heading 2 (or type ## )'], ['h3', 'H3', '', 'Heading 3 (or type ### )'],
  ['bold', 'B', '⌘B', 'Bold'], ['italic', 'I', '⌘I', 'Italic'], ['strike', 'S', '⌘⇧X', 'Strikethrough'], ['highlight', '🖍', '', 'Highlight (select text first)'],
  ['bullet', '•≡', '', 'Bulleted list'], ['numbered', '1≡', '', 'Numbered list'],
  ['link', '🔗', '⌘⇧U', 'Link'], ['quote', '❝', '', 'Quote'], ['code', '</>', '', 'Code'], ['codeblock', '{ }', '', 'Code block']
]

export default function NotesView({ openId }: { openId?: string }) {
  const [notes, setNotes] = useState(getNotes)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(openId ?? sortNotes(getNotes())[0]?.id ?? null)
  const [confirmDel, setConfirmDel] = useState(false)
  const [popup, setPopup] = useState<null | { kind: 'color' | 'remind' | 'marker'; anchor: DOMRect }>(null)
  const [marker, setMarker] = useState(() => localStorage.getItem('raven:marker') ?? 'yellow') // last highlighter colour
  const editor = useRef<RichHandle>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pending = useRef<{ id: string; html: string } | null>(null) // unsaved edit; the editor may be gone when we flush
  const picker = useRef<HTMLInputElement>(null)
  const [imgMenu, setImgMenu] = useState<{ x: number; y: number; img: HTMLImageElement } | null>(null)
  // Resizing: click an image to select it, then drag the corner handle (or pick a size from its right-click menu).
  // The width is kept on the <img width>; the height follows the picture's shape.
  const body = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<{ img: HTMLImageElement; box: { left: number; top: number; width: number; height: number } } | null>(null)
  const boxOf = (img: HTMLImageElement) => {
    const r = img.getBoundingClientRect(), b = body.current!.getBoundingClientRect()
    return { left: r.left - b.left + body.current!.scrollLeft, top: r.top - b.top + body.current!.scrollTop, width: r.width, height: r.height }
  }
  const pick = (img: HTMLImageElement | null) => setPicked(img ? { img, box: boxOf(img) } : null)
  const noteChanged = () => {
    if (!note) return
    pending.current = { id: note.id, html: editor.current?.html() ?? '' }
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 400)
  }
  const sizeImage = (img: HTMLImageElement, width: number | null) => {
    if (width) img.setAttribute('width', String(Math.round(width))); else img.removeAttribute('width')
    noteChanged()
    requestAnimationFrame(() => img.isConnected && pick(img))
  }
  function dragResize(e: React.PointerEvent) {
    if (!picked) return
    e.preventDefault()
    const { img } = picked, x0 = e.clientX, w0 = img.getBoundingClientRect().width
    const max = (img.closest('.rich') as HTMLElement).clientWidth - 4
    const move = (ev: PointerEvent) => { img.setAttribute('width', String(Math.round(Math.max(60, Math.min(max, w0 + ev.clientX - x0))))); pick(img) }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('img-resizing'); noteChanged() }
    document.body.classList.add('img-resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  useEffect(() => setPicked(null), [sel])
  const [imgMsg, setImgMsg] = useState('')
  useEffect(() => { if (!imgMsg) return; const t = setTimeout(() => setImgMsg(''), 3000); return () => clearTimeout(t) }, [imgMsg])
  // Pasted, dropped or picked images are saved on this computer (like the notes) and placed at the cursor.
  async function addImages(files: FileList | File[]) {
    const imgs = [...files].filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return setImgMsg('Only images can be added to a note')
    for (const f of imgs) {
      const r = await window.raven.noteImage(f)
      if (r.error || !r.data) { setImgMsg(r.error ?? 'Couldn’t add the image'); continue }
      editor.current?.insertHtml(`<img src="${r.data}" alt="">`)
    }
  }

  useEffect(() => {
    const reload = () => setNotes(getNotes())
    window.addEventListener('raven:notes', reload)
    return () => window.removeEventListener('raven:notes', reload)
  }, [])
  useEffect(() => { if (openId) setSel(openId) }, [openId])
  useEffect(() => { setConfirmDel(false); setPopup(null) }, [sel])

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return sortNotes(notes).filter((n) => !s || noteTitle(n).toLowerCase().includes(s) || noteText(n.html).toLowerCase().includes(s))
  }, [notes, q])
  const note = notes.find((n) => n.id === sel)

  const flush = () => { clearTimeout(timer.current); if (pending.current) { updateNote(pending.current.id, { html: pending.current.html }); pending.current = null } }
  useEffect(() => flush, []) // save when leaving Notes
  const create = () => { flush(); setQ(''); setSel(addNote().id) }

  return (
    <div className="notes" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n' && e.altKey) { e.preventDefault(); create() } }}>
      <aside className="notes-list">
        <div className="notes-top">
          <input className="notes-search" type="search" placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search notes" />
          <button className="btn-save notes-new" onClick={create} title={`New note (${kbd('⌘⌥N')})`}><Icon name="plus" size={14} /> New</button>
        </div>
        {list.map((n) => (
          <button key={n.id} className={`note-row ${n.id === sel ? 'on' : ''}`} onClick={() => { flush(); setSel(n.id) }}
            style={n.color ? { '--note': NOTE_COLORS[n.color] } as React.CSSProperties : undefined} data-color={n.color ? '' : undefined}>
            <div className="note-row-head"><b>{n.pinned && '📌 '}{noteTitle(n)}</b><span className="muted">{when(n.updated)}</span></div>
            {n.remindAt && !n.reminded && <div className="note-row-rem">⏰ {friendlyWhen(toServer(new Date(n.remindAt)))}</div>}
            <div className="muted note-row-snip">{noteText(n.html).slice(0, 120) || (n.html.includes('<img') ? '🖼️ Image' : 'No content yet')}</div>
          </button>
        ))}
        {!list.length && <div className="muted notes-none">{q ? `No notes match “${q}”.` : 'No notes yet.'}</div>}
        <div className="muted notes-local">🔒 Notes are saved on this computer only.</div>
      </aside>

      <section className="note-edit">
        {note ? (
          <>
            <div className="note-bar" style={note.color ? { borderTop: `4px solid ${NOTE_COLORS[note.color]}` } : undefined}>
              {TOOLS.map(([kind, label, key, tip], i) => (
                <span key={kind} className="fmt-wrap">
                  {['bold', 'highlight', 'bullet', 'link'].includes(kind) && <span className="fmt-sep" />}
                  <button className={`fmt fmt-${kind}`} title={`${tip}${key ? ` (${kbd(key)})` : ''}`} aria-label={tip}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => kind === 'highlight' ? setPopup({ kind: 'marker', anchor: e.currentTarget.getBoundingClientRect() }) : editor.current?.format(kind)}>
                    {kind === 'highlight' ? <span className="marker-btn">{label}<i style={{ background: MARKERS[marker] }} /></span> : label}</button>
                </span>
              ))}
              <span className="note-bar-gap" />
              <button className="fmt" title="Note colour" aria-label="Note colour" onClick={(e) => setPopup({ kind: 'color', anchor: e.currentTarget.getBoundingClientRect() })}>
                <span className="note-swatch" style={{ background: note.color ? NOTE_COLORS[note.color] : 'transparent' }} /></button>
              <button className={`fmt ${note.remindAt && !note.reminded ? 'on' : ''}`} title="Remind me about this note" aria-label="Remind me"
                onClick={(e) => setPopup({ kind: 'remind', anchor: e.currentTarget.getBoundingClientRect() })}><Icon name="clock" size={16} /></button>
              <button className={`fmt ${note.pinned ? 'on' : ''}`} title={note.pinned ? 'Unpin' : 'Pin to top'} onClick={() => updateNote(note.id, { pinned: !note.pinned })}><Icon name="pin" size={16} /></button>
              <button className="fmt" title="Insert image (or paste / drop one)" aria-label="Insert image" onMouseDown={(e) => e.preventDefault()} onClick={() => picker.current?.click()}>
                <Icon name="image" size={16} /></button>
              <input ref={picker} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden
                onChange={(e) => { if (e.target.files?.length) addImages(e.target.files); e.target.value = '' }} />
              <button className="fmt" title="Copy text" onClick={() => navigator.clipboard.writeText(`${noteTitle(note)}\n\n${editor.current?.html() ? noteText(editor.current.html()) : ''}`)}><Icon name="copy" size={16} /></button>
              {confirmDel
                ? <><span className="muted">Delete this note?</span>
                  <button className="rem-btn danger" onClick={() => { clearTimeout(timer.current); pending.current = null; deleteNote(note.id); setSel(sortNotes(getNotes())[0]?.id ?? null) }}>Delete</button>
                  <button className="rem-btn" onClick={() => setConfirmDel(false)}>Cancel</button></>
                : <button className="fmt danger" title="Delete note" onClick={() => setConfirmDel(true)}><Icon name="trash" size={16} /></button>}
            </div>
            <input key={`t-${note.id}`} className="note-title" placeholder="Title" defaultValue={note.title} autoFocus={!note.title && !note.html}
              onChange={(e) => updateNote(note.id, { title: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); editor.current?.focus() } }} aria-label="Note title" />
            <div className="note-meta muted">
              Edited {new Date(note.updated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}{note.from && <> · from {note.from}</>}
              {note.remindAt && (
                <span className={`note-rem ${note.reminded ? 'done' : ''}`}>
                  ⏰ {note.reminded ? 'Reminded' : 'Reminder'} {friendlyWhen(toServer(new Date(note.remindAt)))}
                  <button className="link" aria-label="Remove reminder" title="Remove reminder" onClick={() => updateNote(note.id, { remindAt: undefined, reminded: undefined })}>✕</button>
                </span>
              )}
            </div>
            {popup?.kind === 'remind' && (
              <WhenMenu anchor={popup.anchor} title="Remind me about this note" presets={REMIND_PRESETS()} onClose={() => setPopup(null)}
                onPick={(at) => updateNote(note.id, { remindAt: +parseServer(at), reminded: false })} />
            )}
            {popup?.kind === 'marker' && (
              <>
                <div className="menu-backdrop" onMouseDown={(e) => e.preventDefault()} onClick={() => setPopup(null)} />
                <div className="menu note-colors" role="menu" aria-label="Highlight colour" style={{ top: popup.anchor.bottom + 4, left: Math.max(8, popup.anchor.left - 20), bottom: 'auto' }}>
                  {Object.entries(MARKERS).map(([k, c]) => (
                    <button key={k} role="menuitem" className={`note-swatch big ${marker === k ? 'on' : ''}`} title={`${k[0].toUpperCase() + k.slice(1)} highlight`} aria-label={`${k} highlight`}
                      style={{ background: c }} onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { setMarker(k); localStorage.setItem('raven:marker', k); editor.current?.format('highlight', k); setPopup(null) }} />
                  ))}
                  <button role="menuitem" className="note-swatch big" title="Remove highlight" aria-label="Remove highlight" onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { editor.current?.format('highlight', ''); setPopup(null) }}>✕</button>
                </div>
              </>
            )}
            {popup?.kind === 'color' && (
              <>
                <div className="menu-backdrop" onClick={() => setPopup(null)} />
                <div className="menu note-colors" role="menu" style={{ top: popup.anchor.bottom + 4, left: Math.min(popup.anchor.left - 100, window.innerWidth - 240), bottom: 'auto' }}>
                  <button role="menuitem" className={`note-swatch big ${!note.color ? 'on' : ''}`} title="No colour" onClick={() => { updateNote(note.id, { color: undefined }); setPopup(null) }}>✕</button>
                  {Object.entries(NOTE_COLORS).map(([k, c]) => (
                    <button key={k} role="menuitem" className={`note-swatch big ${note.color === k ? 'on' : ''}`} title={k[0].toUpperCase() + k.slice(1)} aria-label={k}
                      style={{ background: c }} onClick={() => { updateNote(note.id, { color: k }); setPopup(null) }} />
                  ))}
                </div>
              </>
            )}
            <div className="note-body" ref={body}
              onMouseDown={(e) => { const t = e.target as HTMLElement; if (t.closest('.img-handle')) return; pick(t.tagName === 'IMG' && t.closest('.rich') ? t as HTMLImageElement : null) }}
              onKeyDown={() => picked && setPicked(null)}
              onScroll={() => picked && pick(picked.img)}
              onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
              onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); addImages(e.dataTransfer.files) } }}
              onContextMenu={(e) => {
                const img = e.target as HTMLElement
                if (img.tagName !== 'IMG') return
                e.preventDefault()
                setImgMenu({ x: e.clientX, y: Math.min(e.clientY, window.innerHeight - 260), img: img as HTMLImageElement })
              }}>
              {imgMsg && <div className="sb-error sb-flash note-img-msg" role="status">{imgMsg}</div>}
              {imgMenu && <>
                <div className="menu-backdrop" onClick={() => setImgMenu(null)} onContextMenu={(e) => { e.preventDefault(); setImgMenu(null) }} />
                <div className="menu row-ctx" role="menu" style={{ left: imgMenu.x, top: imgMenu.y }} onKeyDown={(e) => e.key === 'Escape' && setImgMenu(null)}>
                  <button role="menuitem" autoFocus onClick={async () => { const r = await window.raven.copyNoteImage(imgMenu.img.getAttribute('src') ?? ''); setImgMenu(null); if (r.error) setImgMsg(r.error) }}>
                    📋 Copy image</button>
                  <div className="row-ctx-sep" />
                  <div className="row-ctx-label">Size</div>
                  {([['Small', 200], ['Medium', 360], ['Large', 560], ['Full width', -1], ['Original size', 0]] as const).map(([label, w]) => (
                    <button key={label} role="menuitem" onClick={() => {
                      const img = imgMenu.img
                      setImgMenu(null)
                      sizeImage(img, w === -1 ? (img.closest('.rich') as HTMLElement).clientWidth - 4 : w || null)
                    }}>{label}</button>
                  ))}
                </div>
              </>}
              {picked && picked.img.isConnected && (
                <div className="img-pick" style={picked.box}>
                  <span className="img-size">{Math.round(picked.box.width)} px</span>
                  <div className="img-handle" title="Drag to resize" onPointerDown={dragResize} />
                </div>
              )}
              <RichInput key={note.id} ref={editor} label="Note" allowImages onFiles={addImages}
                initialHtml={sanitizeNote(note.html)}
                onChange={() => { noteChanged(); if (picked) pick(picked.img) }} />
            </div>
          </>
        ) : (
          <div className="inbox-empty muted">
            <div className="empty-big">📝</div>
            <b>Your notes</b>
            <p>Jot down to-dos, meeting notes or anything else. Use <b>More → Add to notes</b> on a message to keep it here.</p>
            <button className="btn-save" onClick={create}>＋ New note</button>
          </div>
        )}
      </section>
    </div>
  )
}
