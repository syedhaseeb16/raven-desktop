// Forward a message to channels and/or people (raven_message.forward_message — server copies files and opens DMs).
import { useState } from 'react'
import { api } from '../lib/api'
import Avatar from './Avatar'
import ErrorNote from './ErrorNote'

export type Destination = { id: string; label: string; type: 'Channel' | 'User'; image?: string; icon?: string }

export default function ForwardDialog({ messageId, preview, destinations, onClose, onDone }: {
  messageId: string
  preview: string
  destinations: Destination[]
  onClose: () => void
  onDone: (count: number) => void
}) {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Destination[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ql = q.trim().toLowerCase()
  const list = destinations.filter((d) => !picked.some((p) => p.id === d.id) && (!ql || d.label.toLowerCase().includes(ql))).slice(0, 40)

  async function send() {
    setBusy(true)
    try {
      await api('raven.api.raven_message.forward_message', { message_id: messageId, message_receivers: picked.map((d) => ({ name: d.id, type: d.type })) }, 'POST')
      onDone(picked.length)
    } catch (e: any) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Forward message" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top"><h3>Forward message</h3><button className="thread-close" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="add-people">
          <input autoFocus placeholder="Search channels or people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search destinations" />
          {picked.length > 0 && (
            <div className="picked">
              {picked.map((d) => <span key={d.id} className="pill">{d.icon ?? ''} {d.label} <button onClick={() => setPicked((p) => p.filter((x) => x.id !== d.id))} aria-label={`Remove ${d.label}`}>✕</button></span>)}
            </div>
          )}
          <div className="member-list forward-list">
            {list.map((d) => (
              <button key={`${d.type}-${d.id}`} className="member" onClick={() => { setPicked((p) => [...p, d]); setQ('') }}>
                {d.type === 'User' ? <Avatar name={d.label} image={d.image} size={24} /> : <span className="sr-icon">{d.icon}</span>}
                <span className="member-name">{d.label}</span>
              </button>
            ))}
            {list.length === 0 && <div className="inbox-empty muted">No matches.</div>}
          </div>
          <div className="msg-preview">{preview || 'Attachment'}</div>
          <ErrorNote text={error} />
          <div className="modal-actions">
            <button className="btn-plain" onClick={onClose}>Cancel</button>
            <button className="btn-save" disabled={busy || !picked.length} onClick={send}>{busy ? 'Forwarding…' : `Forward${picked.length ? ` to ${picked.length}` : ''}`}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
