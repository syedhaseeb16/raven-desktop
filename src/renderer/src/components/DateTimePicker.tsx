// Desktop-style date & time picker: month grid, time stepper, and your reminders / scheduled messages
// marked on their days (click a day to see them). Works in local time; callers convert with toServer().
import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { parseServer } from '../lib/format'
import { stripTags } from '../lib/html'

type CalEvent = { at: Date; kind: 'reminder' | 'scheduled'; text: string }

// One fetch per picker open: the server is the source of truth, and both lists are small.
function useEvents() {
  const [events, setEvents] = useState<CalEvent[]>([])
  useEffect(() => {
    const short = (s?: string) => stripTags(s ?? '').trim().slice(0, 80) || 'Message'
    Promise.all([
      api<any[]>('raven.api.reminders.get_reminders').catch(() => []),
      api<any[]>('raven.api.scheduled_message.get_scheduled_messages', {}).catch(() => [])
    ]).then(([rem, sched]) => setEvents([
      ...(rem ?? []).filter((r) => !r.is_read).map((r) => ({ at: parseServer(r.remind_at), kind: 'reminder' as const, text: r.description || short(r.message_text || r.message_content) })),
      ...(sched ?? []).map((s) => ({ at: parseServer(s.scheduled_time), kind: 'scheduled' as const, text: short(s.text) }))
    ].sort((a, b) => +a.at - +b.at)))
  }, [])
  return events
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
const sameDay = (a: Date, b: Date) => dayKey(a) === dayKey(b)
const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const TIMES = [9 * 60, 12 * 60, 15 * 60, 18 * 60] // quick picks, minutes after midnight
const WEEK_START = 1 // Monday

export function DateTimePicker({ value, onChange, min = new Date() }: { value: Date | null; onChange: (d: Date) => void; min?: Date }) {
  const events = useEvents()
  const sel = value ?? defaultTime(min)
  const [month, setMonth] = useState(() => new Date(sel.getFullYear(), sel.getMonth(), 1))
  const today = new Date()
  const minDay = new Date(min.getFullYear(), min.getMonth(), min.getDate())

  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>()
    for (const e of events) m.set(dayKey(e.at), [...(m.get(dayKey(e.at)) ?? []), e])
    return m
  }, [events])

  const cells = useMemo(() => {
    const lead = (month.getDay() - WEEK_START + 7) % 7
    return Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), 1 - lead + i))
  }, [month])
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + ((i + WEEK_START - 1 + 7) % 7)).toLocaleDateString([], { weekday: 'narrow' })) // Jan 1 2024 was a Monday

  const setDay = (d: Date) => onChange(new Date(d.getFullYear(), d.getMonth(), d.getDate(), sel.getHours(), sel.getMinutes()))
  const setMinutes = (mins: number) => onChange(new Date(sel.getFullYear(), sel.getMonth(), sel.getDate(), 0, mins))
  const step = (delta: number) => onChange(new Date(+sel + delta * 60e3))
  const dayEvents = byDay.get(dayKey(sel)) ?? []
  const past = sel <= min

  return (
    <div className="dtp" onKeyDown={(e) => {
      const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
      if (move && (e.target as HTMLElement).classList.contains('dtp-day')) {
        e.preventDefault()
        const d = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() + move, sel.getHours(), sel.getMinutes())
        if (d >= minDay) { onChange(d); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)) }
      }
    }}>
      <div className="dtp-head">
        <button type="button" className="dtp-nav" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          disabled={month <= new Date(minDay.getFullYear(), minDay.getMonth(), 1)}>‹</button>
        <b>{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</b>
        <button type="button" className="dtp-nav" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button>
        <button type="button" className="dtp-today" onClick={() => { setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setDay(today) }}>Today</button>
      </div>
      <div className="dtp-grid" role="grid" aria-label="Choose a date">
        {weekdays.map((w, i) => <span key={i} className="dtp-wd" aria-hidden>{w}</span>)}
        {cells.map((d) => {
          const ev = byDay.get(dayKey(d)) ?? []
          const off = d.getMonth() !== month.getMonth()
          const disabled = d < minDay
          const on = sameDay(d, sel)
          return (
            <button key={dayKey(d)} type="button" role="gridcell" aria-selected={on} disabled={disabled} tabIndex={on ? 0 : -1}
              className={`dtp-day ${off ? 'off' : ''} ${on ? 'on' : ''} ${sameDay(d, today) ? 'today' : ''}`}
              title={ev.length ? `${ev.length} item${ev.length > 1 ? 's' : ''} on this day` : undefined}
              onClick={() => { setDay(d); if (off) setMonth(new Date(d.getFullYear(), d.getMonth(), 1)) }}>
              {d.getDate()}
              {ev.length > 0 && <span className="dtp-dots">{[...new Set(ev.map((e) => e.kind))].map((k) => <i key={k} className={k} />)}</span>}
            </button>
          )
        })}
      </div>

      <div className="dtp-time">
        <span className="muted">Time</span>
        <button type="button" className="dtp-step" aria-label="15 minutes earlier" onClick={() => step(-15)}>−</button>
        <b className="dtp-clock" aria-live="polite">{fmtTime(sel)}</b>
        <button type="button" className="dtp-step" aria-label="15 minutes later" onClick={() => step(15)}>+</button>
        <span className="dtp-chips">
          {TIMES.map((t) => {
            const d = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate(), 0, t)
            return <button key={t} type="button" className={`dtp-chip ${sel.getHours() * 60 + sel.getMinutes() === t ? 'on' : ''}`} disabled={d <= min} onClick={() => setMinutes(t)}>{fmtTime(d).replace(':00', '')}</button>
          })}
        </span>
      </div>

      <div className="dtp-events">
        <div className="dtp-events-title muted">{sel.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}{dayEvents.length ? ` · ${dayEvents.length} planned` : ' · nothing planned'}</div>
        {dayEvents.map((e, i) => (
          <div key={i} className={`dtp-ev ${e.kind}`}>
            <span className="dtp-ev-time">{fmtTime(e.at)}</span>
            <span>{e.kind === 'reminder' ? '⏰' : '🕒'}</span>
            <span className="dtp-ev-text">{e.text}</span>
          </div>
        ))}
      </div>
      {past && value && <div className="dtp-warn">Pick a time in the future.</div>}
    </div>
  )
}

// Next full hour after `min` (or 9 AM tomorrow if that's late at night).
export function defaultTime(min = new Date()) {
  const d = new Date(min)
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  if (d.getHours() >= 21 || d.getHours() < 7) { d.setDate(d.getDate() + (d.getHours() >= 21 ? 1 : 0)); d.setHours(9) }
  return d
}
