// Channel details (About / Members) and Create channel. APIs confirmed from Raven v3.2.0 source.
import { FormEvent, useEffect, useState } from 'react'
import { api } from '../lib/api'
import Avatar from './Avatar'
import ErrorNote from './ErrorNote'

type U = { name: string; full_name: string; user_image?: string; type?: string; enabled?: 0 | 1 }
type Member = { is_admin: 0 | 1; channel_member_name?: string | null }
export type ChannelInfo = { name: string; channel_name: string; channel_description?: string; type: string; workspace?: string; is_direct_message: 0 | 1 }

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="modal-bg" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <h3>{title}</h3>
          <button className="thread-close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ChannelDetails({ channel, me, users, online, initialTab = 'about', onClose, onLeft, onChanged }: {
  channel: ChannelInfo
  me: string
  users: Record<string, U>
  online: Set<string>
  initialTab?: 'about' | 'members'
  onClose: () => void
  onLeft: () => void
  onChanged: () => void // channel list needs a refresh
}) {
  const [tab, setTab] = useState(initialTab)
  const [members, setMembers] = useState<Record<string, Member>>({})
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState(channel.channel_name)
  const [descDraft, setDescDraft] = useState(channel.channel_description ?? '')
  const [confirmLeave, setConfirmLeave] = useState(false)

  const loadMembers = () =>
    api<Record<string, Member>>('raven.api.raven_channel_member.get_channel_members', { channel_id: channel.name })
      .then(setMembers)
      .catch((e) => setError(e.message))
  useEffect(() => { loadMembers() }, [channel.name])
  useEffect(() => window.raven.on((event, d) => {
    if (event === 'channel_members_updated' && d?.channel_id === channel.name) loadMembers()
  }), [channel.name])

  const amAdmin = !!members[me]?.is_admin
  const name = (id: string) => users[id]?.full_name ?? id
  const ids = Object.keys(members).sort((a, b) => name(a).localeCompare(name(b)))
  const ql = q.trim().toLowerCase()
  const candidates = Object.values(users)
    .filter((u) => !members[u.name] && u.type !== 'Bot' && u.enabled !== 0 && (!ql || u.full_name?.toLowerCase().includes(ql) || u.name.includes(ql)))
    .slice(0, 50)

  const run = (p: Promise<any>) => p.catch((e) => { setError(e.message); throw e })

  async function addPeople() {
    if (!picked.length) return
    await run(api('raven.api.raven_channel_member.add_channel_members', { channel_id: channel.name, members: picked }, 'POST'))
    setPicked([]); setQ(''); setAdding(false)
    loadMembers()
  }
  async function remove(userId: string) {
    await run(api('raven.api.raven_channel_member.remove_channel_member', { user_id: userId, channel_id: channel.name }, 'POST'))
    loadMembers()
  }
  async function leave() {
    await run(api('raven.api.raven_channel.leave_channel', { channel_id: channel.name }, 'POST'))
    onLeft()
  }
  async function saveAbout(e: FormEvent) {
    e.preventDefault()
    await run(api('frappe.client.set_value', { doctype: 'Raven Channel', name: channel.name, fieldname: { channel_name: nameDraft.trim(), channel_description: descDraft } }, 'POST'))
    setEditing(false)
    onChanged()
  }

  const isOpen = channel.type === 'Open' // everyone in the workspace is a member

  return (
    <Modal title={`${channel.type === 'Private' ? '🔒' : '#'} ${channel.channel_name}`} onClose={onClose} wide>
      <div className="inbox-tabs modal-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'about'} className={tab === 'about' ? 'on' : ''} onClick={() => setTab('about')}>About</button>
        <button role="tab" aria-selected={tab === 'members'} className={tab === 'members' ? 'on' : ''} onClick={() => setTab('members')}>Members {ids.length || ''}</button>
      </div>
      <ErrorNote text={error} />

      {tab === 'about' && (editing ? (
        <form className="form" onSubmit={saveAbout}>
          <label htmlFor="cn">Channel name</label>
          <input id="cn" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} required maxLength={80} autoFocus />
          <label htmlFor="cd">Description</label>
          <textarea id="cd" value={descDraft} onChange={(e) => setDescDraft(e.target.value)} rows={3} />
          <div className="modal-actions">
            <button type="button" className="btn-plain" onClick={() => setEditing(false)}>Cancel</button>
            <button className="btn-save">Save</button>
          </div>
        </form>
      ) : (
        <div className="about">
          <div className="about-box">
            <div className="about-row"><b>Channel name</b><span>{channel.channel_name}</span></div>
            <div className="about-row"><b>Description</b><span className={channel.channel_description ? '' : 'muted'}>{channel.channel_description || 'No description'}</span></div>
            <div className="about-row"><b>Type</b><span>{channel.type}{isOpen ? ' (everyone in the workspace)' : ''}</span></div>
            {amAdmin && <button className="link" onClick={() => setEditing(true)}>Edit</button>}
          </div>
          {!isOpen && (confirmLeave ? (
            <div className="about-box danger-box">
              <span>Leave {channel.type === 'Private' ? 'this private channel? You’ll need an invite to rejoin.' : 'this channel?'}</span>
              <div className="modal-actions">
                <button className="btn-plain" onClick={() => setConfirmLeave(false)}>Cancel</button>
                <button className="btn-danger" onClick={leave}>Leave channel</button>
              </div>
            </div>
          ) : (
            <button className="leave" onClick={() => setConfirmLeave(true)}>Leave channel</button>
          ))}
        </div>
      ))}

      {tab === 'members' && (adding ? (
        <div className="add-people">
          <input autoFocus placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
          {picked.length > 0 && (
            <div className="picked">
              {picked.map((id) => <span key={id} className="pill">{name(id)} <button onClick={() => setPicked((p) => p.filter((x) => x !== id))} aria-label={`Remove ${name(id)}`}>✕</button></span>)}
            </div>
          )}
          <div className="member-list">
            {candidates.map((u) => (
              <label key={u.name} className="member">
                <input type="checkbox" checked={picked.includes(u.name)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, u.name] : p.filter((x) => x !== u.name)))} />
                <Avatar name={u.full_name} image={u.user_image} size={32} />
                <span className="member-name">{u.full_name}<span className="muted"> · {u.name}</span></span>
              </label>
            ))}
            {candidates.length === 0 && <div className="inbox-empty muted">No one else to add.</div>}
          </div>
          <div className="modal-actions">
            <button className="btn-plain" onClick={() => { setAdding(false); setPicked([]) }}>Cancel</button>
            <button className="btn-save" disabled={!picked.length} onClick={addPeople}>Add {picked.length || ''}</button>
          </div>
        </div>
      ) : (
        <div className="member-list">
          {!isOpen && (
            <button className="member add" onClick={() => setAdding(true)}><span className="file-icon">＋</span> Add people</button>
          )}
          {ids.map((id) => (
            <div key={id} className="member">
              <span className="presence-wrap light">
                <Avatar name={name(id)} image={users[id]?.user_image} size={32} />
                <i className={`presence ${online.has(id) ? 'on' : ''}`} />
              </span>
              <span className="member-name">{name(id)}{id === me && <span className="muted"> (you)</span>}</span>
              {!!members[id].is_admin && <span className="muted tag">Admin</span>}
              {amAdmin && id !== me && !isOpen && <button className="link danger" onClick={() => remove(id)}>Remove</button>}
            </div>
          ))}
        </div>
      ))}
    </Modal>
  )
}

export function CreateChannel({ workspace, onClose, onCreated }: { workspace: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [type, setType] = useState<'Public' | 'Private' | 'Open'>('Public')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const ch = await api('raven.api.raven_channel.create_channel', { channel_name: name.trim(), channel_description: desc, type, workspace }, 'POST')
      onCreated(ch.name)
    } catch (e: any) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <Modal title="Create a channel" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label htmlFor="nc">Name</label>
        <div className="prefixed"><span>#</span>
          <input id="nc" autoFocus required maxLength={80} placeholder="e.g. plan-budget" value={name}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/\s+/g, '-'))} />
        </div>
        <label htmlFor="nd">Description <span className="muted">(optional)</span></label>
        <textarea id="nd" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What’s this channel about?" />
        <fieldset className="types">
          <legend>Visibility</legend>
          {([
            ['Public', 'Anyone in the workspace can find and join'],
            ['Private', 'Only invited people can see it'],
            ['Open', 'Everyone in the workspace is a member']
          ] as const).map(([t, hint]) => (
            <label key={t} className="type-opt">
              <input type="radio" name="type" checked={type === t} onChange={() => setType(t)} />
              <span><b>{t}</b><span className="muted"> — {hint}</span></span>
            </label>
          ))}
        </fieldset>
        <ErrorNote text={error} />
        <div className="modal-actions">
          <button type="button" className="btn-plain" onClick={onClose}>Cancel</button>
          <button className="btn-save" disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create'}</button>
        </div>
      </form>
    </Modal>
  )
}

// Name a new channel group, or rename one. check() returns an error message, or '' when the name is fine.
export function GroupNameDialog({ title, initial = '', check, onSave, onClose }: {
  title: string; initial?: string; check: (name: string) => string; onSave: (name: string) => void; onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const error = name.trim() ? check(name.trim()) : ''
  return (
    <Modal title={title} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !error) { onSave(name.trim()); onClose() } }}>
        <label htmlFor="gn">Group name</label>
        <input id="gn" autoFocus maxLength={60} placeholder="e.g. Projects" value={name} onChange={(e) => setName(e.target.value)} />
        <ErrorNote text={error} />
        <p className="muted">Only you see your groups. They're saved to your Raven profile, so Raven web shows them too.</p>
        <div className="modal-actions">
          <button type="button" className="btn-plain" onClick={onClose}>Cancel</button>
          <button className="btn-save" disabled={!name.trim() || !!error}>Save</button>
        </div>
      </form>
    </Modal>
  )
}

// Your workspaces and the public ones you can join.
type WsRow = { name: string; workspace_name?: string; logo?: string; type?: string; description?: string; can_only_join_via_invite?: 0 | 1; workspace_member_name?: string | null }
export function WorkspacesDialog({ workspaces, onClose, onChanged }: { workspaces: WsRow[]; onClose: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  async function run(w: WsRow, method: string) {
    setBusy(w.name)
    try { await api(method, { workspace: w.name }, 'POST'); setError(''); onChanged() } catch (e: any) { setError(e.message) } finally { setBusy('') }
  }
  return (
    <div className="modal-bg" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal" role="dialog" aria-label="Workspaces" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top"><h3>Workspaces</h3><button className="thread-close" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="member-list">
          {workspaces.map((w) => (
            <div key={w.name} className="member">
              <Avatar name={w.workspace_name ?? w.name} image={w.logo} size={32} />
              <span className="member-name"><b>{w.workspace_name ?? w.name}</b>{w.description && <span className="muted"> · {w.description}</span>}</span>
              {w.workspace_member_name
                ? <button className="btn-plain" disabled={!!busy} onClick={() => run(w, 'raven.api.workspaces.leave_workspace')}>Leave</button>
                : w.can_only_join_via_invite ? <span className="muted tag">Invite only</span>
                : <button className="btn-save" disabled={!!busy} onClick={() => run(w, 'raven.api.workspaces.join_workspace')}>Join</button>}
            </div>
          ))}
        </div>
        <ErrorNote text={error} />
      </div>
    </div>
  )
}
