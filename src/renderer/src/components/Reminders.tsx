// Reminders ("Remind me about this message") and scheduled messages. All times are server wall time (lib/format).
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import Avatar from './Avatar'
import { parseServer, toServer } from '../lib/format'
import { stripTags } from '../lib/html'
import { DateTimePicker, defaultTime } from './DateTimePicker'
import ErrorNote from './ErrorNote'

export type Reminder = {
  name: string; message: string; channel_id: string; remind_at: string; description?: string; notified: 0 | 1; is_read: 0 | 1
  message_text?: string; message_content?: string; message_type?: string; message_owner?: string; message_is_bot?: 0 | 1; message_bot?: string; message_file?: string
}
export type Scheduled = { name: string; channel_id: string; text: string; scheduled_time: string; status: 'Scheduled' | 'Failed'; error?: string }
type Users = Record<string, { full_name: string; user_image?: string }>

export const fmtWhen = (s: string) => parseServer(s).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// 'Today, 7:15 PM' / 'Yesterday, …' / 'Tomorrow, …', else 'Mon, Dec 7, 7:15 PM'.
export function friendlyWhen(s: string) {
  const d = parseServer(s)
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5)
  const day = ({ [-1]: 'Yesterday', 0: 'Today', 1: 'Tomorrow' } as Record<number, string>)[days]
    ?? d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  return `${day}, ${time}`
}

// Server calendar date `days` from today, at hh:mm.
const dayAt = (days: number, hm = '09:00') => `${toServer(new Date(Date.now() + days * 864e5)).slice(0, 10)} ${hm}:00`
const inMinutes = (m: number) => toServer(new Date(Date.now() + m * 60e3))
function nextMonday() {
  const dow = parseServer(dayAt(0, '12:00')).getUTCDay() // noon PKT is the same UTC day
  return dayAt((8 - dow) % 7 || 7)
}

export const REMIND_PRESETS = (): [string, string][] => [
  ['In 20 minutes', inMinutes(20)], ['In 1 hour', inMinutes(60)], ['In 3 hours', inMinutes(180)],
  ['Tomorrow at 9:00 AM', dayAt(1)], ['Next Monday at 9:00 AM', nextMonday()]
]

// Computed here, instantly: the server's get_next_working_day fails on this site (HRMS ImportError) and only slowed the menu.
export function schedulePresets(): [string, string][] {
  const out: [string, string][] = [['In 1 hour', inMinutes(60)], ['Tomorrow at 9:00 AM', dayAt(1)]]
  const dow = parseServer(dayAt(0, '12:00')).getUTCDay()
  const ahead = dow === 5 ? 3 : dow === 6 ? 2 : 1 // Fri → Mon, Sat → Mon (Sat/Sun off)
  if (ahead > 1) out.push([`Monday at 9:00 AM (next working day)`, dayAt(ahead)])
  out.push(['Next Monday at 9:00 AM', nextMonday()])
  return out.filter((p, i, all) => all.findIndex((q) => q[1] === p[1]) === i)
}

// Popover: presets, or a full calendar (with your reminders/scheduled messages marked). onPick gets server wall time.
export function WhenMenu({ anchor, title, presets, onPick, onClose }: {
  anchor: DOMRect; title: string; presets: [string, string][]; onPick: (at: string) => void; onClose: () => void
}) {
  const [picking, setPicking] = useState(false)
  const [at, setAt] = useState(() => defaultTime())
  const W = picking ? 340 : 280
  const H = picking ? 560 : 60 + presets.length * 34 + 40 // rough height, only to choose a side
  const left = Math.min(Math.max(8, anchor.right - W), window.innerWidth - W - 8)
  // Hug the button: open below it if there's room, else grow upward from just above it.
  const place = anchor.bottom + H < window.innerHeight ? { top: anchor.bottom + 4, bottom: 'auto' } : { top: 'auto', bottom: window.innerHeight - anchor.top + 4 }
  const pick = (s: string) => { onPick(s); onClose() }
  return (
    <>
      <div className="menu-backdrop" onClick={onClose} />
      <div className="menu when-menu" role="menu" style={{ left, width: W, ...place, maxHeight: (place.top === 'auto' ? anchor.top : window.innerHeight - anchor.bottom) - 12, overflowY: 'auto' }}
        onKeyDown={(e) => e.key === 'Escape' && (picking ? setPicking(false) : onClose())}>
        <div className="mention-title muted">{picking ? <button className="link when-back" onClick={() => setPicking(false)}>‹ Back</button> : null} {title}</div>
        {picking ? (
          <>
            <DateTimePicker value={at} onChange={setAt} />
            <div className="when-foot">
              <span className="muted">{fmtWhen(toServer(at))}</span>
              <button className="btn-save" autoFocus disabled={at <= new Date()} onClick={() => pick(toServer(at))}>Set</button>
            </div>
          </>
        ) : (
          <>
            {presets.map(([label, s]) => (
              <button key={label} role="menuitem" onClick={() => pick(s)}>{label} <span className="muted kbd">{fmtWhen(s).split(', ').pop()}</span></button>
            ))}
            <div className="menu-sep" />
            <button role="menuitem" onClick={() => setPicking(true)}>📅 Pick date & time…</button>
          </>
        )}
      </div>
    </>
  )
}

const snippet = (r: Reminder) => stripTags(r.message_text ?? '').trim() || r.message_content?.trim() ||
  (r.message_type === 'Image' ? '📷 Photo' : r.message_type === 'File' ? '📄 File' : r.message_type === 'Poll' ? '📊 Poll' : 'Message')

export function RemindersView({ rows, users, channelLabel, onOpen, onChanged }: {
  rows: Reminder[]
  users: Users
  channelLabel: (channelId: string) => string
  onOpen: (r: Reminder) => void
  onChanged: () => void
}) {
  const [error, setError] = useState('')
  const [snoozing, setSnoozing] = useState<{ r: Reminder; anchor: DOMRect } | null>(null)
  const run = (method: string, args: Record<string, any>) =>
    api(method, args, 'POST').then(() => { setError(''); onChanged() }).catch((e) => setError(e.message))

  const groups: [string, Reminder[]][] = [
    ['Due', rows.filter((r) => r.notified && !r.is_read)],
    ['Upcoming', rows.filter((r) => !r.notified)],
    ['Completed', rows.filter((r) => r.notified && r.is_read).reverse()]
  ]
  return (
    <div className="inbox">
      <ErrorNote text={error} />
      {rows.length === 0 && (
        <div className="inbox-empty muted">
          <div className="empty-big">⏰</div>
          <b>No reminders yet</b>
          <p>Hover over any message and click <b>⏰ Remind me about this</b>, then pick a time.<br />
            When it's due you'll get a notification and it shows here under <b>Due</b>.</p>
        </div>
      )}
      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title}>
          <div className="sr-title">{title} · {list.length}</div>
          {list.map((r) => {
            const who = r.message_is_bot && r.message_bot ? r.message_bot : users[r.message_owner ?? '']?.full_name ?? r.message_owner ?? ''
            const where = channelLabel(r.channel_id) // a DM's label is the person's name: shown once, as the sender
            return (
              <div key={r.name} className={`rem-card ${title.toLowerCase()}`}>
                <button className="rem-open" onClick={() => onOpen(r)} aria-label={`Open message from ${who}`}>
                  <Avatar name={who} image={users[r.message_owner ?? '']?.user_image} size={36} />
                  <div className="rem-main">
                    <div className="rem-head">
                      <b className="rem-who">{who}</b>
                      {where && where !== who && <span className="muted rem-where">in {where}</span>}
                    </div>
                    <div className="rem-snippet">{snippet(r)}</div>
                    {r.description && <div className="muted rem-note">{r.description}</div>}
                  </div>
                  <span className="rem-when" title={fmtWhen(r.remind_at)}>⏰ {friendlyWhen(r.remind_at)}</span>
                </button>
                <div className="rem-actions">
                  {title === 'Due' && <button className="rem-btn primary" onClick={() => run('raven.api.reminders.mark_reminder_read', { message_id: r.message })}>✓ Mark complete</button>}
                  {title !== 'Completed' && <button className="rem-btn" onClick={(e) => setSnoozing({ r, anchor: e.currentTarget.getBoundingClientRect() })}>{title === 'Due' ? 'Remind again' : 'Change time'}</button>}
                  <button className="rem-btn danger" onClick={() => run('raven.api.reminders.delete_reminder', { reminder: r.name })}>Delete</button>
                </div>
              </div>
            )
          })}
        </section>
      ))}
      {snoozing && (
        <WhenMenu anchor={snoozing.anchor} title="Remind me" presets={REMIND_PRESETS()} onClose={() => setSnoozing(null)}
          onPick={(at) => run('raven.api.reminders.snooze_reminder', { reminder: snoozing.r.name, remind_at: at })} />
      )}
    </div>
  )
}

// Send a scheduled message now: Raven's send_now, else (the site's server script makes it fail) a normal send with a
// fixed client_id so it never doubles, then drop the row.
export const sendScheduledNow = (s: Scheduled) => api('raven.api.scheduled_message.send_now', { name: s.name }, 'POST').catch(async () => {
  await api('raven.api.raven_message.send_message_with_attachments',
    { channel_id: s.channel_id, content: s.text, files: [], client_id: `sched-${s.name}`, is_reply: 0, linked_message: null, send_silently: false }, 'POST')
  await api('frappe.client.delete', { doctype: 'Raven Scheduled Message', name: s.name }, 'POST')
})

export function ScheduledDialog({ rows, onChanged, onClose }: { rows: Scheduled[]; onChanged: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState('')
  useEffect(() => { if (!rows.length) onClose() }, [rows.length])
  async function run(name: string, p: Promise<unknown>) {
    setBusy(name)
    await p.catch(() => {})
    setBusy('')
    onChanged()
  }
  return (
    <div className="modal-bg" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal modal-wide" role="dialog" aria-label="Scheduled messages" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top"><h3>🕒 Scheduled messages</h3><button className="thread-close" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="member-list">
          {rows.map((s) => (
            <div key={s.name} className="sched-row">
              <div className="sched-head">
                <b>Sends {fmtWhen(s.scheduled_time)}</b>
                <span>
                  <button className="link" disabled={!!busy} onClick={() => run(s.name, sendScheduledNow(s))}>Send now</button>
                  <button className="link danger" disabled={!!busy} onClick={() => run(s.name, api('frappe.client.delete', { doctype: 'Raven Scheduled Message', name: s.name }, 'POST'))}>Delete</button>
                </span>
              </div>
              <div className="msg-preview">{stripTags(s.text).slice(0, 300)}</div>
              {s.error && <div className="muted">{stripTags(s.error).slice(0, 200)}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
