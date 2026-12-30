import { FormEvent, useState } from 'react'
import Credits from './Credits'
import ErrorNote from './ErrorNote'

// editServer: open with the workspace URL field ready to change (Profile → Change workspace).
export default function Login({ onLogin, initialError = '', editServer = false }: { onLogin: (user: any) => void; initialError?: string; editServer?: boolean }) {
  const [server, setServer] = useState(window.raven.server())
  const [editing, setEditing] = useState(editServer || !server)
  const [serverInput, setServerInput] = useState(server.replace(/^https:\/\//, ''))
  const [usr, setUsr] = useState('')
  const [pwd, setPwd] = useState('')
  const [otp, setOtp] = useState('')
  const [otpStep, setOtpStep] = useState<{ tmp_id: string; prompt: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialError)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    if (!otpStep && (editing || !server)) { // check the workspace address before signing in
      const s = await window.raven.setServer(serverInput)
      if (s.error || !s.data) { setBusy(false); return setError(s.error ?? 'Check the workspace address.') }
      setServer(s.data); setEditing(false); setServerInput(s.data.replace(/^https:\/\//, ''))
    }
    const r = otpStep ? await window.raven.login(usr, pwd, otp, otpStep.tmp_id) : await window.raven.login(usr, pwd)
    setBusy(false)
    if (r.error) return setError(r.error)
    if (r.data.ok) onLogin(r.data.user)
    else setOtpStep(r.data.otp)
  }

  return (
    <div className="login">
      <div className="drag" />
      <div className="logo">R</div>
      <h1>Sign in to Raven</h1>
      <p className="muted">We suggest using the <b>email address you use at work.</b></p>
      <form onSubmit={submit}>
        {otpStep ? (
          <>
            <label htmlFor="otp">{otpStep.prompt}</label>
            <input id="otp" autoFocus inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value)} required />
          </>
        ) : (
          <>
            {editing ? (
              <>
                <label htmlFor="server">Workspace URL</label>
                <input id="server" autoFocus={editServer || !server} inputMode="url" autoCapitalize="off" spellCheck={false} placeholder="erp.your-company.com"
                  value={serverInput} onChange={(e) => setServerInput(e.target.value)} required />
                <p className="muted login-hint">The address of your organisation’s Raven (Frappe) site.</p>
              </>
            ) : (
              <p className="login-server">Workspace: <b>{server.replace(/^https?:\/\//, '')}</b> <button type="button" className="link" onClick={() => setEditing(true)}>Change</button></p>
            )}
            <label htmlFor="usr">Email</label>
            <input id="usr" type="email" autoFocus={!editing} autoComplete="username" placeholder="name@work-email.com" value={usr} onChange={(e) => setUsr(e.target.value)} required />
            <label htmlFor="pwd">Password</label>
            <input id="pwd" type="password" autoComplete="current-password" placeholder="Your password" value={pwd} onChange={(e) => setPwd(e.target.value)} required />
          </>
        )}
        <ErrorNote text={error} className="error" />
        <button className="btn" disabled={busy}>{busy ? 'Signing in…' : otpStep ? 'Verify' : 'Sign In With Email'}</button>
      </form>
      <Credits className="login-credits" />
    </div>
  )
}
