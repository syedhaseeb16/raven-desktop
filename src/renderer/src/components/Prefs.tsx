// Preferences: local app settings (theme, notification options, launch at login) and your Raven profile (name, photo).
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import Avatar from './Avatar'
import { DEFAULT_TONE_LABEL, playTone, showNotification, TONES } from '../lib/notify'
import { isMac } from '../lib/keys'
import Credits from './Credits'
import EmojiPicker from './EmojiPicker'
import ErrorNote from './ErrorNote'
import { DEFAULTS, DEFAULT_QUICK, getPrefs, savePrefs, THEMES, type Custom, type Prefs } from '../lib/prefs'

const MAX_QUICK = 8

type Me = { name: string; full_name: string; user_image?: string }
type Tab = 'profile' | 'appearance' | 'reactions' | 'notifications' | 'general'

export default function Preferences({ me, onMeChange, onClose, initialTab = 'profile' }: {
  me: Me
  onMeChange: (patch: Partial<Me>) => void
  onClose: () => void
  initialTab?: Tab
}) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [prefs, setPrefs] = useState(getPrefs)
  const [fullName, setFullName] = useState(me.full_name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [loginItem, setLoginItem] = useState<boolean | null>(null)
  const [picking, setPicking] = useState<DOMRect | null>(null)
  const [test, setTest] = useState<null | string>(null) // '' = shown by the OS, text = why not

  useEffect(() => { window.raven.loginItem().then((r: any) => setLoginItem(!!r.data)) }, [])
  const set = (patch: Partial<Prefs>) => setPrefs(savePrefs(patch))

  async function saveMe(patch: Partial<Me>, msg: string) {
    setBusy(true)
    setError('')
    try {
      await api('frappe.client.set_value', { doctype: 'Raven User', name: me.name, fieldname: patch }, 'POST')
      onMeChange(patch)
      setSaved(msg)
    } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }

  async function photo(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Choose an image file.')
    setBusy(true)
    const r = await window.raven.upload(file, { doctype: 'Raven User', docname: me.name, fieldname: 'user_image' })
    setBusy(false)
    if (r.error) return setError(r.error)
    saveMe({ user_image: r.data.file_url }, 'Photo updated')
  }

  return (
    <div className="modal-bg" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal modal-wide prefs" role="dialog" aria-label="Preferences" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <h3>Preferences</h3>
          <button className="thread-close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="prefs-body">
          <nav className="prefs-nav" role="tablist">
            {([['profile', '👤 Profile'], ['appearance', '🎨 Themes'], ['reactions', '😀 Reactions'], ['notifications', '🔔 Notifications'], ['general', '⚙️ General']] as [Tab, string][]).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { setTab(id); setSaved(''); setError('') }}>{label}</button>
            ))}
          </nav>
          <section className="prefs-pane">
            {tab === 'profile' && (
              <div className="form">
                <div className="prefs-photo">
                  <Avatar name={me.full_name} image={me.user_image} size={96} />
                  <div>
                    <label className="btn-plain file-btn">Upload photo<input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { photo(e.target.files?.[0]); e.target.value = '' }} /></label>
                    {me.user_image && <button className="link danger" disabled={busy} onClick={() => saveMe({ user_image: '' }, 'Photo removed')}>Remove photo</button>}
                  </div>
                </div>
                <label htmlFor="pf-name">Full name</label>
                <input id="pf-name" value={fullName} maxLength={140} onChange={(e) => setFullName(e.target.value)} />
                <label>Email</label>
                <div className="muted">{me.name}</div>
                <div className="modal-actions">
                  <button className="btn-save" disabled={busy || !fullName.trim() || fullName.trim() === me.full_name}
                    onClick={() => saveMe({ full_name: fullName.trim() }, 'Name saved')}>Save changes</button>
                </div>
              </div>
            )}
            {tab === 'appearance' && <>
              <div className="prefs-label">Message style</div>
              <div className="chat-styles" role="radiogroup" aria-label="Message style">
                {([['simple', 'Simple', 'Everyone on the left, like Slack'], ['bubbles', 'Bubbles', 'Your messages on the right, others on the left']] as const).map(([id, label, hint]) => (
                  <button key={id} role="radio" aria-checked={(prefs.chatStyle ?? 'simple') === id} className={`theme-card chat-style ${(prefs.chatStyle ?? 'simple') === id ? 'on' : ''}`} onClick={() => set({ chatStyle: id })}>
                    <span className={`cs-preview ${id}`}><i className="a" /><span className="l1" /><i className="b" /><span className="l2" /><i className="a" /><span className="l3" /></span>
                    {label}<small className="muted">{hint}</small>
                  </button>
                ))}
              </div>
              <div className="prefs-label">Theme</div>
              <div className="themes" role="radiogroup" aria-label="Theme">
                {THEMES.map(([id, label, rail, sb, accent, dark]) => (
                  <button key={id} role="radio" aria-checked={prefs.theme === id} className={`theme-card ${prefs.theme === id ? 'on' : ''}`} onClick={() => set({ theme: id })}>
                    <span className="theme-swatch" style={{ background: dark ? '#1a1d21' : '#fff' }}>
                      <i style={{ background: rail }} /><i style={{ background: sb }}><em style={{ background: accent }} /></i>
                    </span>
                    {label}{id === 'aubergine' && <span className="muted"> · default</span>}
                  </button>
                ))}
                <button role="radio" aria-checked={prefs.theme === 'custom'} className={`theme-card ${prefs.theme === 'custom' ? 'on' : ''}`} onClick={() => set({ theme: 'custom' })}>
                  <span className="theme-swatch" style={{ background: prefs.custom.dark ? '#1a1d21' : '#fff' }}>
                    <i style={{ background: prefs.custom.rail }} /><i style={{ background: prefs.custom.sb }}><em style={{ background: prefs.custom.accent }} /></i>
                  </span>
                  🎨 Custom
                </button>
                {prefs.theme === 'custom' && (
                  <div className="custom-theme">
                    {([['sb', 'Sidebar'], ['rail', 'Top bar & workspace rail'], ['accent', 'Selected item & buttons']] as [keyof Custom, string][]).map(([k, label]) => (
                      <label key={k} className="color-row">
                        <input type="color" value={prefs.custom[k] as string} onChange={(e) => set({ custom: { ...prefs.custom, [k]: e.target.value } })} /> {label}
                        <code>{prefs.custom[k] as string}</code>
                      </label>
                    ))}
                    <label className="check-row"><input type="checkbox" checked={prefs.custom.dark} onChange={(e) => set({ custom: { ...prefs.custom, dark: e.target.checked } })} /> Dark message area</label>
                    <button className="link" onClick={() => set({ custom: DEFAULTS.custom })}>Reset custom colours</button>
                  </div>
                )}
              </div>
            </>}
            {tab === 'notifications' && (
              <div className="form">
                <label className="check-row"><input type="checkbox" checked={prefs.sound} onChange={(e) => set({ sound: e.target.checked })} /> Play a sound for new notifications</label>
                {prefs.sound && (
                  <div className="tones" role="radiogroup" aria-label="Notification sound">
                    {[['default', `🔔 ${DEFAULT_TONE_LABEL}`], ...Object.entries(TONES).map(([id, t]) => [id, t.label]), ...(prefs.customSound ? [['custom', `🎵 ${prefs.customSoundName ?? 'Custom sound'}`]] : [])].map(([id, label]) => (
                      <button key={id} role="radio" aria-checked={prefs.tone === id} className={`tone ${prefs.tone === id ? 'on' : ''}`}
                        onClick={() => { set({ tone: id, tonePicked: true }); playTone(id, prefs.customSound) }}>▶ {label}</button>
                    ))}
                    <label className="tone tone-upload">＋ Custom sound…
                      <input type="file" accept="audio/*" hidden onChange={(e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (!f) return
                        if (f.size > 1024 * 1024) return setError('Pick a short sound under 1 MB.')
                        const rd = new FileReader()
                        rd.onload = () => { set({ tone: 'custom', tonePicked: true, customSound: String(rd.result), customSoundName: f.name.replace(/\.[^.]+$/, '') }); playTone('custom', String(rd.result)) }
                        rd.readAsDataURL(f)
                      }} />
                    </label>
                    {prefs.customSound && <button className="link danger" onClick={() => set({ customSound: undefined, customSoundName: undefined, tone: prefs.tone === 'custom' ? 'chime' : prefs.tone })}>Remove custom sound</button>}
                  </div>
                )}
                <label className="check-row"><input type="checkbox" checked={prefs.preview} onChange={(e) => set({ preview: e.target.checked })} /> Show message text in notifications</label>
                <label className="check-row"><input type="checkbox" checked={prefs.mutedSilent !== false} onChange={(e) => set({ mutedSilent: e.target.checked })} /> 🔕 Muted chats never ring, not even for @mentions (you still see the pop-up)</label>
                <label className="check-row">🔁 Ring again while a new message is unread:{' '}
                  <select value={prefs.ringAgain ?? 30} onChange={(e) => set({ ringAgain: +e.target.value })} aria-label="Ring again every">
                    {[[0, 'Off'], [15, 'every 15 seconds'], [30, 'every 30 seconds'], [60, 'every minute'], [120, 'every 2 minutes'], [300, 'every 5 minutes']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <p className="muted">You're notified about direct messages, mentions and thread replies, and about other channels while Raven is in the background.
                  Set <b>Do not disturb</b> from your profile menu to pause all notifications.</p>
<button className="btn-plain" onClick={async () => setTest(await showNotification('Raven', prefs.preview ? 'This is how notifications look.' : 'New message', () => {}))}>Send a test notification</button>
                {test === '' && <p className="standup-ok">✓ Sent. If you didn't see it, check Focus / Do Not Disturb on your Mac.</p>}
                {test?.startsWith('toast') && (
                  <p className="muted">✓ Shown as a Raven pop-up (top-right of your screen). macOS doesn't allow system notifications for this unsigned build, so Raven shows its own — with preview, from any app.{' '}
                    <button className="link" onClick={() => window.raven.notificationSettings()}>Notification settings</button></p>
                )}
                {test && !test.startsWith('toast') && (
                  <div className="sb-error">
                    macOS is blocking notifications for Raven, so you'll get the sound and an in-app banner instead.
                    To get system notifications, allow <b>Raven</b> (shows as <b>Electron</b> while developing) in Notification settings.{' '}
                    <button className="link" onClick={() => window.raven.notificationSettings()}>Open Notification settings</button>
                  </div>
                )}
              </div>
            )}
            {tab === 'reactions' && (
              <div className="form">
                <p className="muted">These show when you hover a message, for one-click reactions. Click one to remove it, use ‹ › to reorder (up to {MAX_QUICK}).</p>
                <div className="quick-edit">
                  {prefs.quick.map(([e, n], i) => (
                    <div key={e} className="quick-item">
                      <button className="quick-emoji" title={`Remove :${n}:`} onClick={() => set({ quick: prefs.quick.filter((_, j) => j !== i) })}>{e}<span className="quick-x">✕</span></button>
                      <div className="quick-move">
                        <button disabled={i === 0} aria-label="Move left" onClick={() => { const q = [...prefs.quick]; [q[i - 1], q[i]] = [q[i], q[i - 1]]; set({ quick: q }) }}>‹</button>
                        <button disabled={i === prefs.quick.length - 1} aria-label="Move right" onClick={() => { const q = [...prefs.quick]; [q[i + 1], q[i]] = [q[i], q[i + 1]]; set({ quick: q }) }}>›</button>
                      </div>
                    </div>
                  ))}
                  {prefs.quick.length < MAX_QUICK && (
                    <button className="quick-add" title="Add a quick reaction" onClick={(e) => setPicking(e.currentTarget.getBoundingClientRect())}>＋</button>
                  )}
                </div>
                <button className="link" onClick={() => set({ quick: DEFAULT_QUICK })}>Reset to default</button>
                {picking && <EmojiPicker anchor={picking} onClose={() => setPicking(null)}
                  onPick={(e) => e.native && !prefs.quick.some(([q]) => q === e.native) && set({ quick: [...prefs.quick, [e.native, e.id]] })} />}
              </div>
            )}
            {tab === 'general' && (
              <div className="form">
                <label className="check-row">
                  <input type="checkbox" checked={!!loginItem} disabled={loginItem === null}
                    onChange={(e) => window.raven.loginItem(e.target.checked).then((r: any) => setLoginItem(!!r.data))} /> Open Raven when you log in to your computer
                </label>
                <label className="check-row">
                  <input type="checkbox" checked={!!prefs.blurAll} onChange={(e) => set({ blurAll: e.target.checked })} /> 🙈 Blur messages in every chat (privacy)
                </label>
                <label className="check-row">
                  <input type="checkbox" checked={prefs.cheats !== false} onChange={(e) => set({ cheats: e.target.checked })} /> ✨ Play message effects (messages with !!party, !!birthday…)
                </label>
                <p className="muted">Message text, photos, files and link previews stay blurred until you hover over them. To blur just one chat, use the 🙈 button next to 🔔 in its header.</p>
                <p className="muted">Closing the window keeps Raven running {isMac ? 'in the menu bar' : 'in the system tray'} so you still get notifications. Quit from the {isMac ? 'menu-bar' : 'tray'} icon{isMac ? ' or ⌘Q' : ''}.</p>
              </div>
            )}
            <ErrorNote text={error} />
            {saved && !error && <div className="standup-ok">✓ {saved}</div>}
          </section>
        </div>
        <Credits />
      </div>
    </div>
  )
}
