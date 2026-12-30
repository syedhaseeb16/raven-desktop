// In-app Daily Standup form. The standup bot posts a link to /app/daily-standup/new (ERP form in the browser);
// this answers the same 3 questions inside the channel. Fields read from the live doctype on erp.sarmaaya.pk.
import { FormEvent, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { nowServer } from '../lib/format'
import ErrorNote from './ErrorNote'

export const STANDUP_LINK = /\/app\/daily-standup(\/|$|\?)/

type Doc = { name: string; standup_date?: string; done_yesterday?: string; plan_today?: string; blockers?: string }
const HIST_PAGE = 20

// Has `me` filled today's (server date) standup? One request per day, shared by every bot message in view.
let doneCache: { day: string; p: Promise<boolean> } | null = null
export function standupDone(me: string) {
  const day = nowServer().slice(0, 10)
  if (doneCache?.day !== day) {
    doneCache = { day, p: api<Doc[]>('frappe.client.get_list', { doctype: 'Daily Standup', filters: { owner: me, standup_date: day }, fields: ['name'], limit_page_length: 1 })
      .then((r) => r.length > 0).catch(() => { doneCache = null; return false }) }
  }
  return doneCache.p
}
const markDone = () => { doneCache = { day: nowServer().slice(0, 10), p: Promise.resolve(true) }; window.dispatchEvent(new Event('raven:standup')) }

export default function StandupCard({ me, onClose }: { me: string; onClose: () => void }) {
  const today = nowServer().slice(0, 10) // server date, matches the doctype's "Today" default
  const [doc, setDoc] = useState<Doc | null>(null)
  const [form, setForm] = useState({ done_yesterday: '', plan_today: '', blockers: '' })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [prefilled, setPrefilled] = useState('') // date of the standup whose plan started today's "yesterday"
  // History: your earlier standups in a side panel (null = closed), newest first, older pages load on scroll.
  const [history, setHistory] = useState<Doc[] | null>(null)
  const [histMore, setHistMore] = useState(false)
  const histBusy = useRef(false)
  const histEnd = useRef<HTMLDivElement>(null)
  function loadHistory(start: number) {
    if (histBusy.current) return
    histBusy.current = true
    api<Doc[]>('frappe.client.get_list', {
      doctype: 'Daily Standup', filters: { owner: me, standup_date: ['<', today] },
      fields: ['name', 'standup_date', 'done_yesterday', 'plan_today', 'blockers'],
      order_by: 'standup_date desc', limit_start: start, limit_page_length: HIST_PAGE
    })
      .then((r) => { setHistory((h) => [...(start ? h ?? [] : []), ...(r ?? [])]); setHistMore((r ?? []).length === HIST_PAGE) })
      .catch((e) => { setError(e.message); setHistory((h) => h ?? []) })
      .finally(() => { histBusy.current = false })
  }
  useEffect(() => {
    if (!histMore || !histEnd.current) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadHistory(history?.length ?? 0), { rootMargin: '200px' })
    io.observe(histEnd.current)
    return () => io.disconnect()
  }, [histMore, history])

  useEffect(() => {
    api<Doc[]>('frappe.client.get_list', {
      doctype: 'Daily Standup',
      filters: { owner: me, standup_date: today },
      fields: ['name', 'done_yesterday', 'plan_today', 'blockers'],
      limit_page_length: 1
    })
      .then(async (r) => {
        const d = r?.[0]
        if (d) {
          setDoc(d)
          setForm({ done_yesterday: d.done_yesterday ?? '', plan_today: d.plan_today ?? '', blockers: d.blockers ?? '' })
          return
        }
        // New standup: what you planned last time is usually what you did since, so start "yesterday" from it.
        const last = (await api<Doc[]>('frappe.client.get_list', {
          doctype: 'Daily Standup', filters: { owner: me, standup_date: ['<', today] },
          fields: ['standup_date', 'plan_today'], order_by: 'standup_date desc', limit_page_length: 1
        }).catch(() => []))?.[0]
        if (last?.plan_today?.trim()) {
          setForm((f) => (f.done_yesterday ? f : { ...f, done_yesterday: last.plan_today!.trim() }))
          setPrefilled(last.standup_date ?? '')
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const values = { done_yesterday: form.done_yesterday.trim(), plan_today: form.plan_today.trim(), blockers: form.blockers.trim() }
      if (doc) await api('frappe.client.set_value', { doctype: 'Daily Standup', name: doc.name, fieldname: values }, 'POST')
      else setDoc(await api<Doc>('frappe.client.insert', { doc: { doctype: 'Daily Standup', ...values } }, 'POST'))
      markDone()
      onClose() // saved: the chat's "✓ Today's standup submitted" line confirms it
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const field = (key: keyof typeof form, label: string, required: boolean) => (
    <>
      <label htmlFor={`su-${key}`}>{label}{!required && <span className="muted"> (optional)</span>}</label>
      <textarea id={`su-${key}`} rows={required ? 6 : 3} required={required} value={form[key]} disabled={busy}
        onChange={(e) => { setForm((f) => ({ ...f, [key]: e.target.value }))}} />
    </>
  )

  return (
    // A popup, not inline in the chat; a click outside doesn't close it (typed answers would be lost), Escape does.
    <div className="modal-bg" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
    <div className="standup modal modal-wide" role="dialog" aria-modal="true" aria-label="Daily standup">
    <form className="form standup-form" onSubmit={submit}>
      <div className="standup-head">
        <b>📝 Your standup · {day(today)}</b>
        <span className="standup-tools">
          <button type="button" className={`btn-plain standup-hist-btn ${history ? 'on' : ''}`} aria-pressed={!!history}
            onClick={() => (history ? setHistory(null) : loadHistory(0))}>🕘 History</button>
          <button type="button" className="thread-close" onClick={onClose} aria-label="Close standup form">✕</button>
        </span>
      </div>
      {loading ? <div className="muted">Loading…</div> : (
        <>
          {doc && <div className="muted standup-note">You already filled today’s standup. Edit and save to update it.</div>}
          {!doc && prefilled && <div className="muted standup-note">Question 1 is filled from your plan on {when(prefilled)}. Edit it if things changed.</div>}
          {field('done_yesterday', '1. What did you achieve yesterday?', true)}
          {field('plan_today', '2. What are you planning to do today?', true)}
          {field('blockers', '3. Any blockers?', false)}
          <ErrorNote text={error} />
          <div className="modal-actions">
            <button type="button" className="btn-plain" onClick={onClose}>Close</button>
            <button className="btn-save" disabled={busy}>{busy ? 'Saving…' : doc ? 'Update standup' : 'Save standup'}</button>
          </div>
        </>
      )}
    </form>
    {history && (
      <aside className="standup-history" aria-label="Your earlier standups">
        <div className="standup-head">
          <h4>Your earlier standups</h4>
          <button type="button" className="thread-close" onClick={() => setHistory(null)} aria-label="Close history">✕</button>
        </div>
        {history.length === 0 && <div className="muted">{histBusy.current ? 'Loading…' : 'No earlier standups yet.'}</div>}
        {history.map((h) => (
          <div key={h.name} className="standup-past">
            <div className="standup-past-day">{when(h.standup_date ?? '')}</div>
            {([['Achieved (before this day)', h.done_yesterday], ['Planned for this day', h.plan_today], ['Blockers', h.blockers]] as const).map(([k, v]) => v?.trim()
              ? <div key={k}><span className="muted">{k}</span><p>{v}</p></div> : null)}
          </div>
        ))}
        {histMore && <div ref={histEnd} className="muted standup-past-more">Loading older…</div>}
      </aside>
    )}
    </div>
    </div>
  )
}

const day = (ymd: string) => ymd ? new Date(ymd + 'T00:00:00').toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short', year: ymd.slice(0, 4) === nowServer().slice(0, 4) ? undefined : 'numeric' }) : ''
// "Yesterday · Monday, 21 Dec", "3 days ago · Friday, 18 Dec": relative to today (server date), then the date.
function when(ymd: string) {
  if (!ymd) return ''
  const days = Math.round((Date.parse(nowServer().slice(0, 10)) - Date.parse(ymd)) / 864e5)
  const rel = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? `${days} days ago` : ''
  return rel ? `${rel} · ${day(ymd)}` : day(ymd)
}
