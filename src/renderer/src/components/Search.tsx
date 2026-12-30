import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import Avatar from './Avatar'
import { kbd } from '../lib/keys'
import { stripTags } from '../lib/html'
import { fmtDay, fmtTime, parseServer, toServer } from '../lib/format'
import ErrorNote from './ErrorNote'
import { stripFlash } from '../lib/cheats'

type Ch = { name: string; channel_name: string; type?: string; is_direct_message: 0 | 1; peer_user_id?: string; workspace?: string }
type U = { name: string; full_name: string; user_image?: string; type?: string; enabled?: 0 | 1 }
type Hit = { name: string; channel_id: string; owner: string; creation: string; text?: string; content?: string; file?: string; message_type?: string }
type Tab = 'Message' | 'File'

// Highlights the query inside a snippet.
function mark(text: string, q: string) {
  if (!q) return text
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'))
  return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))
}

export default function Search<C extends Ch>({ scope, channels, users, label, onChannel, onPerson, onMessage }: {
  scope: string
  channels: C[]
  users: Record<string, U>
  label: (c: C) => string
  onChannel: (id: string) => void
  onPerson: (userId: string) => void
  onMessage: (channelId: string, messageId: string) => void
}) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('Message')
  const [hits, setHits] = useState<Hit[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [from, setFrom] = useState('')
  const [inCh, setInCh] = useState('')
  const [since, setSince] = useState(0) // days back; 0 = any time
  const filtered = !!(from || inCh || since)
  const input = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [sel, setSel] = useState(0) // keyboard-highlighted result (↑/↓, Enter)

  // ⌘K / Ctrl+K focuses search, like Slack's jump-to.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); setOpen(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const text = q.trim()
    if (text.length < 2 && !filtered) { setHits([]); setError(''); return }
    setLoading(true)
    const t = setTimeout(() => {
      // Raven 3.2: filter_type "Message" | "File", returns up to 20 rows; date = created after.
      api('raven.api.search.get_search_result', { filter_type: tab, search_text: text || undefined, from_user: from || undefined, in_channel: inCh || undefined,
        date: since ? toServer(new Date(Date.now() - since * 864e5)) : undefined })
        .then((r) => { setHits(Array.isArray(r) ? r : []); setError('') })
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false))
    }, 300)
    return () => clearTimeout(t)
  }, [q, tab, from, inCh, since])

  const ql = q.trim().toLowerCase()
  const chMatches = ql ? channels.filter((c) => !c.is_direct_message && c.channel_name.toLowerCase().includes(ql)).slice(0, 5) : []
  const people = ql ? Object.values(users).filter((u) => u.type !== 'Bot' && u.enabled !== 0 && u.full_name?.toLowerCase().includes(ql)).slice(0, 5) : []
  const byId = new Map(channels.map((c) => [c.name, c]))
  const close = () => { setOpen(false); input.current?.blur() }
  // Picking a result (Enter or click) runs it and clears the box, ready for the next search.
  const pick = (fn: () => void) => () => { fn(); setQ(''); setHits([]); setSel(0); close() }
  // Every selectable result in on-screen order, so ↑/↓ walk channels → people → messages/files.
  const items: (() => void)[] = [
    ...chMatches.map((c) => () => onChannel(c.name)),
    ...people.map((u) => () => onPerson(u.name)),
    ...(loading ? [] : hits.map((h) => () => onMessage(h.channel_id, h.name)))
  ]
  useEffect(() => setSel(0), [q, tab, from, inCh, since, hits])
  useEffect(() => { panel.current?.querySelector('.sr-sel')?.scrollIntoView({ block: 'nearest' }) }, [sel])
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') return close()
    if (!items.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      setSel((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length)
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      pick(items[Math.min(sel, items.length - 1)])()
    }
  }
  const row = (i: number) => ({ className: i === sel ? 'sr-sel' : '', onMouseEnter: () => setSel(i), 'aria-selected': i === sel })

  return (
    <div className="search">
      <input ref={input} value={q} placeholder={`Search ${scope}  (${kbd('⌘K')})`} aria-label="Search" onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }} onKeyDown={onKeyDown}
        role="combobox" aria-expanded={open} aria-controls="search-results" />
      {open && (
        <>
          <div className="menu-backdrop" onClick={close} />
          <div className="search-panel" id="search-results" ref={panel} role="listbox" aria-label="Search results" onKeyDown={(e) => e.key === 'Escape' && close()}>
            {chMatches.length > 0 && <div className="sr-title">Channels</div>}
            {chMatches.map((c, i) => (
              <button key={c.name} role="option" {...row(i)} className={`sr-row ${row(i).className}`} onClick={pick(() => onChannel(c.name))}>
                <span className="sr-icon">{c.type === 'Private' ? '🔒' : '#'}</span>{mark(c.channel_name, q.trim())}
              </button>
            ))}
            {people.length > 0 && <div className="sr-title">People</div>}
            {people.map((u, j) => (
              <button key={u.name} role="option" {...row(chMatches.length + j)} className={`sr-row ${row(chMatches.length + j).className}`} onClick={pick(() => onPerson(u.name))}>
                <Avatar name={u.full_name} image={u.user_image} size={20} />{mark(u.full_name, q.trim())}
              </button>
            ))}

            <div className="sr-tabs" role="tablist">
              {(['Message', 'File'] as Tab[]).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}s</button>
              ))}
            </div>
            <div className="sr-filters">
              <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From">
                <option value="">From: anyone</option>
                {Object.values(users).filter((u) => u.type !== 'Bot' && u.enabled !== 0).sort((a, b) => a.full_name.localeCompare(b.full_name))
                  .map((u) => <option key={u.name} value={u.name}>{u.full_name}</option>)}
              </select>
              <select value={inCh} onChange={(e) => setInCh(e.target.value)} aria-label="In">
                <option value="">In: anywhere</option>
                {channels.map((c) => <option key={c.name} value={c.name}>{label(c)}</option>)}
              </select>
              <select value={since} onChange={(e) => setSince(+e.target.value)} aria-label="Date">
                <option value={0}>Any time</option><option value={1}>Today</option><option value={7}>Past week</option>
                <option value={30}>Past month</option><option value={365}>Past year</option>
              </select>
            </div>
            {loading && <div className="sr-empty muted">Searching…</div>}
            <ErrorNote text={error} />
            {!loading && !error && (q.trim().length >= 2 || filtered) && hits.length === 0 && <div className="sr-empty muted">No {tab.toLowerCase()}s{q.trim() && <> match “{q.trim()}”</>}.</div>}
            {!ql && !filtered && <div className="sr-empty muted">Type to search, or pick a person, channel or date.</div>}
            {!loading && hits.map((h, k) => {
              const idx = chMatches.length + people.length + k
              const ch = byId.get(h.channel_id)
              const d = parseServer(h.creation)
              const snippet = tab === 'File' ? decodeURIComponent(h.file?.split('/').pop() ?? '') : stripFlash(stripTags(h.text ?? h.content ?? ''))
              return (
                <button key={h.name} role="option" {...row(idx)} className={`sr-msg ${row(idx).className}`} onClick={pick(() => onMessage(h.channel_id, h.name))}>
                  <Avatar name={users[h.owner]?.full_name ?? h.owner} image={users[h.owner]?.user_image} size={32} />
                  <div className="sr-msg-main">
                    <div className="sr-msg-head">
                      <b>{users[h.owner]?.full_name ?? h.owner}</b>
                      <span className="muted">{ch ? label(ch) : h.channel_id} · {fmtDay(d)} {fmtTime(d)}</span>
                    </div>
                    <div className="sr-snippet">{tab === 'File' ? '📄 ' : ''}{mark(snippet.slice(0, 240), q.trim())}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
