// Profile menu: availability + custom status (Raven User fields), sign out.
import { useState } from 'react'
import { api } from '../lib/api'
import Avatar, { LeaveIcon } from './Avatar'
import { kbd } from '../lib/keys'
import Credits from './Credits'
import Icon from './Icon'
import ErrorNote from './ErrorNote'

export type Availability = '' | 'Available' | 'Away' | 'Do not disturb' | 'Invisible'
type Me = { name: string; full_name: string; user_image?: string; availability_status?: string; custom_status?: string }

const OPTIONS: [Availability, string, string][] = [
  ['Available', 'Active', 'on'],
  ['Away', 'Away', 'away'],
  ['Do not disturb', 'Do not disturb (no notifications)', 'dnd'],
  ['Invisible', 'Appear offline', 'off']
]
const PRESETS = ['📅 In a meeting', '🚌 Commuting', '🤒 Out sick', '🌴 On vacation', '🏡 Working remotely']

// CSS class for a presence dot.
export function presenceClass(online: boolean, status?: string) {
  if (status === 'Invisible') return ''
  if (status === 'Do not disturb') return 'dnd'
  if (status === 'Away') return 'away'
  return online ? 'on' : ''
}
export const presenceLabel = (online: boolean, status?: string) =>
  status === 'Do not disturb' ? 'Do not disturb' : ({ on: 'Active', away: 'Away' } as Record<string, string>)[presenceClass(online, status)] ?? 'Offline'
export const onLeave = (custom?: string) => !!custom?.startsWith('🌴')

export default function ProfileMenu({ me, onChange, onClose, onLogout, onSwitch, onPrefs }: {
  me: Me
  onChange: (patch: Partial<Me>) => void
  onClose: () => void
  onLogout: () => void
  onSwitch: () => void // sign out and pick another workspace URL
  onPrefs: (tab: 'profile' | 'appearance') => void
}) {
  const [custom, setCustom] = useState(me.custom_status ?? '')
  const [error, setError] = useState('')

  async function save(patch: { availability_status?: Availability; custom_status?: string }) {
    const before = { availability_status: me.availability_status, custom_status: me.custom_status }
    onChange(patch) // optimistic
    try {
      await api('frappe.client.set_value', { doctype: 'Raven User', name: me.name, fieldname: patch }, 'POST')
      setError('')
    } catch (e: any) {
      onChange(before)
      setError(e.message)
    }
  }

  const current = me.availability_status || 'Available'
  return (
    <>
      <div className="menu-backdrop" onClick={onClose} />
      <div className="menu" role="menu" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="menu-head">
          <Avatar name={me.full_name} image={me.user_image} size={36} status={me.custom_status} />
          <div className="menu-who">
            <b title={me.full_name}>{me.full_name}</b>
            <div className="muted" title={me.name}>{me.custom_status || me.name}</div>
          </div>
        </div>

        <form className="status-form" onSubmit={(e) => { e.preventDefault(); save({ custom_status: custom.trim() }) }}>
          <input placeholder="What’s your status?" value={custom} maxLength={100} onChange={(e) => setCustom(e.target.value)} aria-label="Custom status" />
          {custom !== (me.custom_status ?? '') && <button className="btn-save">Save</button>}
          {me.custom_status && custom === me.custom_status && <button type="button" className="btn-plain" onClick={() => { setCustom(''); save({ custom_status: '' }) }}>Clear</button>}
        </form>
        {!me.custom_status && (
          <div className="presets">
            {PRESETS.map((p) => <button key={p} className="pill" onClick={() => { setCustom(p); save({ custom_status: p }) }}>{p}</button>)}
          </div>
        )}

        <div className="menu-sep" />
        {OPTIONS.map(([value, label, cls]) => (
          <button key={value} role="menuitemradio" aria-checked={current === value} onClick={() => save({ availability_status: value })}>
            <i className={`presence inline ${cls}`} /> {label} {current === value && <span className="check">✓</span>}
          </button>
        ))}
        <ErrorNote text={error} />
        <div className="menu-sep" />
        <button role="menuitem" onClick={() => onPrefs('profile')}>Edit profile</button>
        <button role="menuitem" onClick={() => onPrefs('appearance')}>Preferences <span className="muted kbd">{kbd('⌘,')}</span></button>
        <div className="menu-sep" />
        <button role="menuitem" onClick={onSwitch}>Change workspace URL…</button>
        <button role="menuitem" onClick={() => onLogout()}>Sign out of Raven</button>
        <Credits className="menu-credits" />
      </div>
    </>
  )
}

// Profile card shown when clicking a person's name, avatar or @mention.
type Person = { name: string; full_name: string; user_image?: string; type?: string; availability_status?: string; custom_status?: string; contact_number?: string }
// HR details, when the server lets you read this person's Employee record (often only your own).
export type EmployeeInfo = { designation?: string; department?: string; company_email?: string; cell_number?: string; date_of_joining?: string }
export function UserCard({ user, online, anchor, isMe, info, onMessage, onClose }: {
  user: Person; online: boolean; anchor: DOMRect; isMe: boolean; info?: EmployeeInfo; onMessage: () => void; onClose: () => void
}) {
  const [copied, setCopied] = useState('')
  const copy = (v: string) => { navigator.clipboard.writeText(v); setCopied(v); setTimeout(() => setCopied(''), 1500) }
  const email = info?.company_email || (user.name.includes('@') ? user.name : '')
  const phone = info?.cell_number || user.contact_number
  const role = [info?.designation, info?.department?.replace(/ - [A-Z]+$/, '')].filter(Boolean).join(' · ') // drop the company suffix
  const rows: [string, string, string, boolean][] = [ // icon, label, value, copyable
    ...(email ? [['✉️', 'Email', email, true] as [string, string, string, boolean]] : []),
    ...(phone ? [['📞', 'Phone', phone, true] as [string, string, string, boolean]] : []),
    ...(info?.date_of_joining ? [['📅', 'Joined', new Date(info.date_of_joining + 'T00:00:00').toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }), false] as [string, string, string, boolean]] : [])
  ]
  const W = 300
  const left = Math.min(Math.max(8, anchor.left), window.innerWidth - W - 8)
  const below = anchor.bottom + 360 < window.innerHeight
  const cls = presenceClass(online, user.availability_status)
  const status = presenceLabel(online, user.availability_status)
  return (
    <>
      <div className="menu-backdrop" onClick={onClose} />
      <div className="user-card" role="dialog" aria-label={user.full_name} style={{ left, width: W, ...(below ? { top: anchor.bottom + 6 } : { bottom: window.innerHeight - anchor.top + 6 }) }}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <Avatar name={user.full_name} image={user.user_image} size={W - 32} status={user.custom_status} />
        <h3>{user.full_name}</h3>
        {role && <div className="uc-role">{role}</div>}
        {onLeave(user.custom_status) && <div className="uc-leave"><LeaveIcon size={16} /> On leave</div>}
        <div className="uc-status"><i className={`presence inline ${cls}`} />{status}</div>
        {user.custom_status && <div className="uc-custom">{user.custom_status}</div>}
        {rows.length > 0 && (
          <dl className="uc-info">
            {rows.map(([icon, label, value, canCopy]) => (
              <div key={label} className="uc-info-row">
                <dt title={label}>{icon}</dt>
                <dd title={value}>{value}</dd>
                {canCopy && (
                  <button className={`uc-copy-btn ${copied === value ? 'done' : ''}`} onClick={() => copy(value)}
                    title={`Copy ${label.toLowerCase()}`} aria-label={`Copy ${label.toLowerCase()} ${value}`}>
                    {copied === value ? '✓ Copied' : <><Icon name="copy" size={13} /> Copy</>}
                  </button>
                )}
              </div>
            ))}
          </dl>
        )}
        <button className="btn-plain uc-msg" autoFocus onClick={onMessage}>{isMe ? '📝 Message yourself' : '💬 Message'}</button>
      </div>
    </>
  )
}
