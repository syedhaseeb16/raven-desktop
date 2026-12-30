// Pinned messages of a channel (raven_message.get_pinned_messages / raven_channel.toggle_pin_message).
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import Avatar from './Avatar'
import { stripTags } from '../lib/html'
import { fmtDay, fmtTime, parseServer } from '../lib/format'
import ErrorNote from './ErrorNote'
import { stripFlash } from '../lib/cheats'

type P = { name: string; owner: string; creation: string; text?: string; file?: string; message_type: string }
type U = { name: string; full_name: string; user_image?: string }

export default function PinnedMessages({ channelId, pinned, users, onJump, onChanged, onClose }: {
  channelId: string
  pinned: string // pinned_messages_string: refetch when it changes
  users: Record<string, U>
  onJump: (messageId: string) => void
  onChanged: () => void
  onClose: () => void
}) {
  const [rows, setRows] = useState<P[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api<P[]>('raven.api.raven_message.get_pinned_messages', { channel_id: channelId })
      .then((r) => setRows([...r].sort((a, b) => b.creation.localeCompare(a.creation))))
      .catch((e) => setError(e.message))
  }, [channelId, pinned])

  const unpin = (id: string) =>
    api('raven.api.raven_channel.toggle_pin_message', { channel_id: channelId, message_id: id }, 'POST').then(onChanged).catch((e) => setError(e.message))

  return (
    <div className="modal-bg" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal modal-wide" role="dialog" aria-modal="true" aria-label="Pinned messages" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top"><h3>📌 Pinned messages</h3><button className="thread-close" autoFocus onClick={onClose} aria-label="Close">✕</button></div>
        <ErrorNote text={error} />
        {rows === null && !error && <div className="inbox-empty muted">Loading…</div>}
        {rows?.length === 0 && <div className="inbox-empty muted">Nothing is pinned yet. Hover a message and click 📌 to pin it.</div>}
        <div className="member-list">
          {rows?.map((p) => {
            const d = parseServer(p.creation)
            return (
              <div key={p.name} className="inbox-row-wrap">
                <button className="inbox-row" onClick={() => { onJump(p.name); onClose() }}>
                  <Avatar name={users[p.owner]?.full_name ?? p.owner} image={users[p.owner]?.user_image} size={32} />
                  <div className="inbox-main">
                    <div><b>{users[p.owner]?.full_name ?? p.owner}</b> <span className="muted inbox-time">{fmtDay(d)} {fmtTime(d)}</span></div>
                    <div className="inbox-snippet">{stripFlash(stripTags(p.text ?? '')) || (p.file ? `📄 ${decodeURIComponent(p.file.split('/').pop() ?? '')}` : p.message_type)}</div>
                  </div>
                </button>
                <button className="link unsave" onClick={() => unpin(p.name)}>Unpin</button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
