// Full emoji picker (emoji-mart, data bundled so it works offline and under our CSP), plus the workspace's
// custom emoji (Raven Custom Emoji) for reactions, and a form to add a new custom emoji.
import { FormEvent, useEffect, useRef, useState } from 'react'
import data from '@emoji-mart/data'
import { Picker } from 'emoji-mart'
import { isDark } from '../lib/prefs'
import { api, fileUrl } from '../lib/api'
import ErrorNote from './ErrorNote'

export type PickedEmoji = { native?: string; id: string; src?: string } // src: custom emoji image (server path)
type Custom = { name: string; emoji_name: string; image: string; keywords?: string }

let customCache: Promise<Custom[]> | null = null
const loadCustom = () => (customCache ??= api<Custom[]>('frappe.client.get_list', {
  doctype: 'Raven Custom Emoji', fields: ['name', 'emoji_name', 'image', 'keywords'], limit_page_length: 1000, order_by: 'emoji_name asc'
}).catch(() => []))

const W = 352
const H = 435
const FOOTER = 44

export default function EmojiPicker({ anchor, onPick, onClose, custom = false }: {
  anchor: DOMRect; onPick: (e: PickedEmoji) => void; onClose: () => void; custom?: boolean // custom: offer custom emoji (reactions only)
}) {
  const host = useRef<HTMLDivElement>(null)
  const [adding, setAdding] = useState(false)
  const [version, setVersion] = useState(0) // bump to rebuild the picker after adding an emoji

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const list = custom ? await loadCustom() : []
      if (cancelled) return
      const picker = new Picker({
        data,
        theme: isDark() ? 'dark' : 'light',
        previewPosition: 'none',
        skinTonePosition: 'search',
        maxFrequentRows: 2,
        autoFocus: true,
        custom: list.length ? [{
          id: 'custom', name: 'Custom',
          emojis: list.map((c) => ({ id: c.emoji_name, name: c.emoji_name, keywords: (c.keywords ?? '').split(/[,\s]+/).filter(Boolean), skins: [{ src: fileUrl(c.image) }] }))
        }] : [],
        categories: ['frequent', ...(list.length ? ['custom'] : []), 'people', 'nature', 'foods', 'activity', 'places', 'objects', 'symbols', 'flags'],
        onEmojiSelect: (e: { id: string; native?: string }) => {
          const c = list.find((x) => x.emoji_name === e.id && !e.native)
          onPick(c ? { id: c.emoji_name, src: c.image } : { native: e.native, id: e.id })
          onClose()
        }
      })
      host.current?.replaceChildren(picker as unknown as Node)
    })()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { cancelled = true; window.removeEventListener('keydown', onKey); host.current?.replaceChildren() }
  }, [version])

  // Open below the anchor when there's room, otherwise above; keep inside the window.
  const h = H + (custom ? FOOTER : 0)
  const top = anchor.bottom + 4 + h < window.innerHeight ? anchor.bottom + 4 : Math.max(8, anchor.top - h - 4)
  const left = Math.min(Math.max(8, anchor.right - W), window.innerWidth - W - 8)
  return (
    <>
      <div className="menu-backdrop emoji-backdrop" onClick={onClose} />
      <div className="emoji-pop" style={{ top, left, width: W }}>
        <div ref={host} />
        {custom && !adding && <button className="emoji-add" onClick={() => setAdding(true)}>＋ Add custom emoji</button>}
        {adding && <AddCustom onCancel={() => setAdding(false)} onAdded={() => { customCache = null; setAdding(false); setVersion((v) => v + 1) }} />}
      </div>
    </>
  )
}

function AddCustom({ onCancel, onAdded }: { onCancel: () => void; onAdded: () => void }) {
  const [name, setName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const clean = name.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!file || clean.length < 2) return
    setBusy(true)
    setError('')
    try {
      const r = await window.raven.upload(file)
      if (r.error) throw new Error(r.error)
      // Private file: once the emoji record links it, everyone who can read custom emoji can see the image.
      await api('frappe.client.insert', { doc: { doctype: 'Raven Custom Emoji', emoji_name: clean, image: r.data.file_url, keywords: name.trim() } }, 'POST')
      onAdded()
    } catch (err: any) {
      setError(/Duplicate/i.test(err.message) ? `:${clean}: already exists — pick another name.` : err.message)
    } finally { setBusy(false) }
  }

  return (
    <form className="emoji-form" onSubmit={submit}>
      <b>Add custom emoji</b>
      <div className="emoji-form-row">
        <label className="emoji-drop" title="Choose an image (square works best)">
          {preview ? <img src={preview} alt="" /> : <span>🖼️</span>}
          <input type="file" accept="image/png,image/gif,image/jpeg,image/webp" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <input autoFocus placeholder="name, e.g. party_parrot" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} aria-label="Emoji name" />
      </div>
      {clean && <div className="muted small">Shows as <code>:{clean}:</code></div>}
      <ErrorNote text={error} />
      <div className="modal-actions">
        <button type="button" className="btn-plain" onClick={onCancel}>Cancel</button>
        <button className="btn-save" disabled={busy || !file || clean.length < 2}>{busy ? 'Adding…' : 'Add emoji'}</button>
      </div>
    </form>
  )
}
