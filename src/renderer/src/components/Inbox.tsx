// Slack-style "Threads" and "Activity" views. Shapes confirmed from Raven v3.2.0 (raven/api/threads.py, notifications.py).
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import Avatar from './Avatar'
import { stripTags } from '../lib/html'
import { fmtDay, fmtTime, parseServer } from '../lib/format'
import ErrorNote from './ErrorNote'
import { stripFlash } from '../lib/cheats'

// "Load more" that clicks itself when scrolled near (the button stays for keyboard users).
function LoadMore({ onMore }: { onMore: () => void }) {
  const el = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && onMore(), { rootMargin: '300px' })
    if (el.current) io.observe(el.current)
    return () => io.disconnect()
  }, [])
  return <button ref={el} className="btn-plain inbox-more" onClick={onMore}>Load more</button>
}

type U = { name: string; full_name: string; user_image?: string }
type Users = Record<string, U>

export type ThreadRow = {
  name: string // thread channel id (= root message id)
  workspace?: string
  last_message_timestamp?: string
  is_dm_thread?: 0 | 1
  thread_message_id: string
  channel_id: string // parent channel
  message_type: string
  text?: string
  content?: string
  file?: string
  owner: string
  creation: string
  reply_count: number
}

type Note = {
  name: string
  notification_type: 'mention' | 'reaction'
  is_read: 0 | 1
  message_id: string
  channel_id: string
  owner: string
  creation: string
  text?: string
  content?: string
  message_type?: string
  channel_name?: string
  is_thread?: 0 | 1
  is_direct_message?: 0 | 1
  reactors?: string[]
  reactions?: { reaction: string; is_custom: 0 | 1 }[]
}

const when = (s?: string) => {
  if (!s) return ''
  const d = parseServer(s)
  return `${fmtDay(d)} ${fmtTime(d)}`
}
const snippet = (r: { text?: string; content?: string; file?: string; message_type?: string }) =>
  (r.content || stripFlash(stripTags(r.text ?? '')) || (r.file ? `📄 ${decodeURIComponent(r.file.split('/').pop() ?? '')}` : r.message_type) || '').slice(0, 280)

const PAGE = 20

export function ThreadsView({ workspace, users, unread, channelLabel, onOpen }: {
  workspace: string | null
  users: Users
  unread: Record<string, number>
  channelLabel: (channelId: string) => string
  onOpen: (t: ThreadRow) => void
}) {
  const [rows, setRows] = useState<ThreadRow[]>([])
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = (start: number) => {
    setLoading(true)
    api<ThreadRow[]>('raven.api.threads.get_all_threads', { workspace, start_after: start, limit: PAGE, only_show_unread: onlyUnread, fetch_members: false })
      .then((r) => { setRows((cur) => (start ? [...cur, ...r] : r)); setMore(r.length === PAGE); setError('') })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(() => load(0), [workspace, onlyUnread])

  return (
    <div className="inbox">
      <div className="inbox-tabs" role="tablist">
        <button role="tab" aria-selected={!onlyUnread} className={!onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(false)}>All</button>
        <button role="tab" aria-selected={onlyUnread} className={onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(true)}>Unread</button>
      </div>
      <ErrorNote text={error} />
      {!loading && !error && rows.length === 0 && <div className="inbox-empty muted">{onlyUnread ? 'You’re all caught up.' : 'Threads you take part in will show up here.'}</div>}
      {rows.map((t) => {
        const n = unread[t.name] ?? 0
        return (
          <button key={t.name} className={`inbox-row ${n ? 'unread' : ''}`} onClick={() => onOpen(t)}>
            <Avatar name={users[t.owner]?.full_name ?? t.owner} image={users[t.owner]?.user_image} size={36} />
            <div className="inbox-main">
              <div className="inbox-head">
                <span className="inbox-where">{t.is_dm_thread ? 'Direct message' : channelLabel(t.channel_id)}</span>
                {n > 0 && <span className="badge">{n}</span>}
              </div>
              <div><b>{users[t.owner]?.full_name ?? t.owner}</b> <span className="muted inbox-time">{when(t.creation)}</span></div>
              <div className="inbox-snippet">{snippet(t)}</div>
              <div className="inbox-meta">
                💬 {t.reply_count} {t.reply_count === 1 ? 'reply' : 'replies'}
                {t.last_message_timestamp && <span className="muted"> · Last reply {when(t.last_message_timestamp)}</span>}
              </div>
            </div>
          </button>
        )
      })}
      {loading && <div className="inbox-empty muted">Loading…</div>}
      {!loading && more && <LoadMore onMore={() => load(rows.length)} />}
    </div>
  )
}

export function ActivityView({ users, channelLabel, onOpen, onChanged }: {
  users: Users
  channelLabel: (channelId: string) => string
  onOpen: (n: Note) => void
  onChanged: () => void // unread count changed
}) {
  const [rows, setRows] = useState<Note[]>([])
  const [filter, setFilter] = useState<'' | 'mention' | 'reaction'>('')
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = (start: number) => {
    setLoading(true)
    api<Note[]>('raven.api.notifications.get_notifications', { notification_type: filter || undefined, limit: PAGE, start })
      .then((r) => { setRows((cur) => (start ? [...cur, ...r] : r)); setMore(r.length === PAGE); setError('') })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(() => load(0), [filter])

  // Refresh when new mentions/reactions arrive.
  useEffect(() => window.raven.on((event) => {
    if (event === 'raven_mention' || event === 'raven_reaction_notification') load(0)
  }), [filter])

  async function markAll() {
    await api('raven.api.notifications.mark_all_notifications_read', {}, 'POST').catch((e) => setError(e.message))
    setRows((r) => r.map((n) => ({ ...n, is_read: 1 })))
    onChanged()
  }

  function openNote(n: Note) {
    if (!n.is_read) {
      api('raven.api.notifications.mark_message_notifications_read', { message_ids: [n.message_id] }, 'POST').then(onChanged).catch(() => {})
      setRows((r) => r.map((x) => (x.message_id === n.message_id ? { ...x, is_read: 1 } : x)))
    }
    onOpen(n)
  }

  const where = (n: Note) => (n.is_thread ? 'a thread' : n.is_direct_message ? 'a direct message' : channelLabel(n.channel_id) || `#${n.channel_name}`)

  return (
    <div className="inbox">
      <div className="inbox-tabs" role="tablist">
        {([['', 'All'], ['mention', '@ Mentions'], ['reaction', 'Reactions']] as const).map(([v, l]) => (
          <button key={v} role="tab" aria-selected={filter === v} className={filter === v ? 'on' : ''} onClick={() => setFilter(v)}>{l}</button>
        ))}
        <button className="inbox-markall" onClick={markAll}>Mark all as read</button>
      </div>
      <ErrorNote text={error} />
      {!loading && !error && rows.length === 0 && <div className="inbox-empty muted">Mentions and reactions to your messages will show up here.</div>}
      {rows.map((n) => {
        const mention = n.notification_type === 'mention'
        const actor = mention ? n.owner : n.reactors?.[0] ?? ''
        const others = mention ? 0 : (n.reactors?.length ?? 1) - 1
        return (
          <button key={`${n.notification_type}-${n.name}`} className={`inbox-row ${n.is_read ? '' : 'unread'}`} onClick={() => openNote(n)}>
            <span className="inbox-kind">{mention ? '@' : n.reactions?.[0]?.is_custom ? '★' : n.reactions?.[0]?.reaction ?? '☺'}</span>
            <Avatar name={users[actor]?.full_name ?? actor} image={users[actor]?.user_image} size={36} />
            <div className="inbox-main">
              <div className="inbox-head">
                <span>
                  <b>{users[actor]?.full_name ?? actor}</b>{others > 0 && ` and ${others} other${others > 1 ? 's' : ''}`}
                  {mention ? ' mentioned you in ' : ` reacted ${n.reactions?.filter((r) => !r.is_custom).map((r) => r.reaction).join(' ')} to your message in `}
                  <b>{where(n)}</b>
                </span>
                {!n.is_read && <i className="dot" aria-label="Unread" />}
              </div>
              <div className="inbox-snippet">{snippet(n)}</div>
              <div className="muted inbox-time">{when(n.creation)}</div>
            </div>
          </button>
        )
      })}
      {loading && <div className="inbox-empty muted">Loading…</div>}
      {!loading && more && <LoadMore onMore={() => load(rows.length)} />}
    </div>
  )
}

type Saved = { name: string; channel_id: string; owner: string; creation: string; text?: string; content?: string; file?: string; message_type?: string }

// "Later": messages the user saved (frappe likes on Raven Message).
export function LaterView({ users, channelLabel, onOpen }: {
  users: Users
  channelLabel: (channelId: string) => string
  onOpen: (s: Saved) => void
}) {
  const [rows, setRows] = useState<Saved[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = (start: number) => {
    setLoading(true)
    api<Saved[]>('raven.api.raven_message.get_saved_messages', { limit: PAGE, start })
      .then((r) => { setRows((cur) => (start ? [...cur, ...r] : r)); setMore(r.length === PAGE); setError('') })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(() => load(0), [])
  useEffect(() => window.raven.on((event) => { if (event === 'message_saved') load(0) }), [])

  async function unsave(s: Saved) {
    setRows((r) => r.filter((x) => x.name !== s.name))
    await api('raven.api.raven_message.save_message', { message_id: s.name, add: 'No' }, 'POST').catch((e) => setError(e.message))
  }

  return (
    <div className="inbox">
      <ErrorNote text={error} />
      {!loading && !error && rows.length === 0 && <div className="inbox-empty muted">Save messages with 🔖 to come back to them later.</div>}
      {rows.map((s) => (
        <div key={s.name} className="inbox-row-wrap">
          <button className="inbox-row" onClick={() => onOpen(s)}>
            <Avatar name={users[s.owner]?.full_name ?? s.owner} image={users[s.owner]?.user_image} size={36} />
            <div className="inbox-main">
              <div className="inbox-head"><span className="inbox-where">{channelLabel(s.channel_id) || 'Thread / direct message'}</span></div>
              <div><b>{users[s.owner]?.full_name ?? s.owner}</b> <span className="muted inbox-time">{when(s.creation)}</span></div>
              <div className="inbox-snippet">{snippet(s)}</div>
            </div>
          </button>
          <button className="link unsave" onClick={() => unsave(s)} title="Remove from Later">Remove</button>
        </div>
      ))}
      {loading && <div className="inbox-empty muted">Loading…</div>}
      {!loading && more && <LoadMore onMore={() => load(rows.length)} />}
    </div>
  )
}
