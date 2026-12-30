import { useEffect, useState } from 'react'
import Login from './components/Login'
import Workspace from './components/Workspace'
import { clearCache } from './lib/api'
import { setServerTimeZone } from './lib/format'

const ME = 'raven:me' // last signed-in user: no internet at start-up opens the app with it instead of the login screen

export default function App() {
  const [user, setUser] = useState<any>(undefined) // undefined = checking, null = logged out
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false) // opened from saved data; keep checking until the server answers
  const [switching, setSwitching] = useState(false) // signed out to change the workspace URL
  const [gen, setGen] = useState(0) // bumped when the server answers after an offline start: reloads everything

  const check = () => window.raven.session().then((r) => {
    const saved = (() => { try { return JSON.parse(localStorage.getItem(ME) ?? 'null') } catch { return null } })()
    if (r.data) {
      setServerTimeZone(window.raven.serverTimeZone()) // read from the server during the session check
      localStorage.setItem(ME, JSON.stringify(r.data))
      setUser(r.data)
      setOffline((was) => { if (was) setGen((g) => g + 1); return false })
    } else if (r.error && saved) { // no internet or server down: a real sign-out comes back as no user, not an error
      setUser((u: any) => u ?? saved)
      setOffline(true)
    } else {
      setError(r.error ?? '')
      setUser(null)
    }
  })
  useEffect(() => { check() }, [])
  useEffect(() => {
    if (!offline) return
    const t = setInterval(check, 10_000)
    window.addEventListener('online', check)
    return () => { clearInterval(t); window.removeEventListener('online', check) }
  }, [offline])

  if (user === undefined) return <div className="center muted">Loading…</div>
  if (!user) return <Login editServer={switching} onLogin={(u: any) => { setServerTimeZone(window.raven.serverTimeZone()); localStorage.setItem(ME, JSON.stringify(u)); setSwitching(false); setUser(u) }} initialError={error} />

  return (
    <Workspace key={gen} me={user} serverDown={offline} onLogout={async (switchServer?: boolean) => {
      await window.raven.logout() // clears local cookies even if the server call fails
      localStorage.removeItem(ME)
      clearCache()
      // Chats, pins and groups belong to that workspace.
      if (switchServer) ['raven:lastOpen', 'raven:lastWorkspace', 'raven:pins'].forEach((k) => localStorage.removeItem(k))
      setSwitching(!!switchServer)
      setOffline(false)
      setUser(null)
    }} />
  )
}
