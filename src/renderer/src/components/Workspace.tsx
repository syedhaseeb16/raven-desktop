import { useEffect, useMemo, useRef, useState } from 'react'
import { api, NET_ERR } from '../lib/api'
import Avatar from './Avatar'
import MessagePane, { Msg } from './MessagePane'
import { nowServer, parseServer, toServer } from '../lib/format'
import Search from './Search'
import { stripTags } from '../lib/html'
import { ChannelDetails, CreateChannel, GroupNameDialog, WorkspacesDialog } from './ChannelDialogs'
import PinnedMessages from './Pinned'
import { ActivityView, LaterView, ThreadsView, ThreadRow } from './Inbox'
import NotesView from './Notes'
import { blurredChats, isNameBlurred, toggleBlur } from '../lib/blur'
import { getNotes, noteTitle, updateNote } from '../lib/noteStore'
import ProfileMenu, { EmployeeInfo, onLeave, presenceClass, presenceLabel, UserCard } from './Profile'
import Preferences from './Prefs'
import { getPrefs, savePrefs } from '../lib/prefs'
import { Banner, playTone, showNotification } from '../lib/notify'
import { cheatToEmoji, flashOnly, playCheat, playFlash, stripFlash } from '../lib/cheats'
import { htmlToText } from '../lib/html'
import { kbd, SHORTCUTS } from '../lib/keys'
import { getDrafts } from '../lib/drafts'
import Icon from './Icon'
import { friendlyWhen, Reminder, RemindersView, Scheduled } from './Reminders'
import ErrorNote from './ErrorNote'

type Channel = {
  name: string
  channel_name: string
  channel_description?: string
  type: 'Public' | 'Private' | 'Open'
  workspace?: string
  is_direct_message: 0 | 1
  is_self_message?: 0 | 1
  is_archived?: 0 | 1
  is_thread?: 0 | 1
  member_id?: string
  muted?: 0 | 1
  peer_user_id?: string
  last_message_timestamp?: string
  pinned_messages_string?: string
}
type RavenUser = { name: string; full_name: string; user_image?: string; type?: string; enabled?: 0 | 1; availability_status?: string; custom_status?: string; contact_number?: string
  channel_groups?: Group[]; grouped_channels?: Grouped[] }
// Channel groups: Raven User child tables (same as Raven web's "Customize sidebar"). Row names come from the server; keep them on re-save.
type Group = { name?: string; group_name: string; sort_by?: string }
type Grouped = { name?: string; channel_id: string; channel_group: string }
const RECENT = 'Recent Activity'
type Ws = { name: string; workspace_name?: string; logo?: string; type?: string; description?: string; can_only_join_via_invite?: 0 | 1; workspace_member_name?: string | null }

const LAST_WS = 'raven:lastWorkspace'
const LAST_OPEN = 'raven:lastOpen' // { channelId, view }: reopened on start
const COLLAPSED = 'raven:collapsed'

export default function Workspace({ me: meProp, onLogout, serverDown }: { me: RavenUser; onLogout: (switchServer?: boolean) => void; serverDown?: boolean }) {
  const [me, setMe] = useState(meProp)
  const meRef = useRef(me)
  meRef.current = me
  const [workspaces, setWorkspaces] = useState<Ws[]>([])
  const [channels, setChannels] = useState<Channel[]>([])
  const [dms, setDms] = useState<Channel[]>([])
  const [users, setUsers] = useState<Record<string, RavenUser>>({})
  const [unread, setUnread] = useState<Record<string, number>>({})
  const [wsId, setWsId] = useState<string | null>(localStorage.getItem(LAST_WS))
  const [channelId, setChannelId] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(COLLAPSED) ?? '{}') } catch { return {} } })
  const [menu, setMenu] = useState(false)
  const [error, setError] = useState('')
  const [thread, setThread] = useState<{ id: string; parent: Msg; focus?: string } | null>(null)
  const [jump, setJump] = useState<string | undefined>() // message to open at (from search)
  const [view, setView] = useState<'channel' | 'threads' | 'activity' | 'later' | 'reminders' | 'notes'>('channel')
  const [threadUnread, setThreadUnread] = useState<Record<string, number>>({})
  const [noteCount, setNoteCount] = useState(0)
  const [dialog, setDialog] = useState<null | 'about' | 'members' | 'create' | 'pins' | 'workspaces' | 'shortcuts'>(null)

  const [online, setOnline] = useState<Set<string>>(new Set())
  const [prefsTab, setPrefsTab] = useState<null | 'profile' | 'appearance'>(null)
  const [card, setCard] = useState<{ id: string; anchor: DOMRect } | null>(null)
  const [dmQ, setDmQ] = useState('') // Direct messages filter / find someone to message
  const dmSearch = useRef<HTMLInputElement>(null)
  const [drafts, setDrafts] = useState(getDrafts)
  useEffect(() => {
    const update = () => setDrafts(getDrafts())
    window.addEventListener('raven:drafts', update)
    return () => window.removeEventListener('raven:drafts', update)
  }, [])
  const step = useRef<(dir: 1 | -1, unreadOnly: boolean) => void>(() => {})
  const openRef = useRef<string | null>(null)
  openRef.current = channelId
  const viewRef = useRef(view)
  viewRef.current = view
  const threadRef = useRef<string | null>(null)
  threadRef.current = thread?.id ?? null

  // Network hiccups aren't shown: the Offline pill covers it and everything reloads on reconnect.
  const fail = (e: Error) => (e.message === 'AUTH' ? onLogout() : NET_ERR.test(e.message) ? undefined : setError(e.message))
  const loadChannels = () =>
    api('raven.api.raven_channel.get_all_channels', { hide_archived: true })
      .then((ch) => { setChannels(ch.channels ?? []); setDms(ch.dm_channels ?? []) })
      .catch(fail)
  const loadUnread = () =>
    api('raven.api.raven_message.get_unread_count_for_channels')
      .then((un) => setUnread(Object.fromEntries((Array.isArray(un) ? un : []).map((u: any) => [u.name, u.unread_count]))))
      .catch(fail)

  const loadThreadUnread = () =>
    api('raven.api.threads.get_unread_threads')
      .then((r) => setThreadUnread(Object.fromEntries((Array.isArray(r) ? r : []).map((t: any) => [t.name, t.unread_count]))))
      .catch(() => {})
  const [reminders, setReminders] = useState<Reminder[]>([])
  const remindedRef = useRef<Set<string> | null>(null) // fired reminders already notified (null until first load)
  const loadReminders = () =>
    api<Reminder[]>('raven.api.reminders.get_reminders').then((rows) => {
      setReminders(rows)
      const due = rows.filter((r) => r.notified && !r.is_read)
      if (remindedRef.current && meRef.current.availability_status !== 'Do not disturb') {
        for (const r of due) {
          if (remindedRef.current.has(r.name)) continue
          const body = stripTags(r.message_text ?? '').trim() || r.message_content || 'Message'
          showNotification('⏰ Reminder', getPrefs().preview ? body.slice(0, 200) : 'You asked to be reminded about a message', () => openReminder(r))
        }
      }
      remindedRef.current = new Set(due.map((r) => r.name))
    }).catch(() => {})
  useEffect(() => {
    const reload = () => loadReminders()
    window.addEventListener('raven:reminders', reload)
    return () => window.removeEventListener('raven:reminders', reload)
  }, [])
  // Your approved leave from the ERP becomes your Raven status ("🌴 On leave until …"), so others see it on your
  // profile. Only a status we set is changed or cleared; one you typed yourself is left alone.
  useEffect(() => {
    const LEAVE_KEY = 'raven:autoLeaveStatus'
    async function syncLeave() {
      const today = toServer(new Date()).slice(0, 10)
      try {
        const emp = await api<{ name: string }[]>('frappe.client.get_list', { doctype: 'Employee', fields: ['name'], filters: [['user_id', '=', meRef.current.name]], limit_page_length: 1 })
        if (!emp?.length) return
        const leave = await api<{ to_date: string; half_day: 0 | 1 }[]>('frappe.client.get_list', {
          doctype: 'Leave Application', fields: ['to_date', 'half_day'], order_by: 'to_date desc', limit_page_length: 1,
          filters: [['employee', '=', emp[0].name], ['status', '=', 'Approved'], ['docstatus', '=', 1], ['from_date', '<=', today], ['to_date', '>=', today]]
        })
        const ours = localStorage.getItem(LEAVE_KEY)
        const current = meRef.current.custom_status ?? ''
        let next: string | null = null
        if (leave?.length) {
          const to = leave[0].to_date
          next = leave[0].half_day && to === today ? '🌴 On half-day leave'
            : to === today ? '🌴 On leave today' : `🌴 On leave until ${parseServer(`${to} 12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}`
          if (current && current !== ours) return // you set your own status: keep it
          localStorage.setItem(LEAVE_KEY, next)
        } else {
          if (!ours || current !== ours) return
          localStorage.removeItem(LEAVE_KEY)
          next = ''
        }
        if (next === current) return
        await api('frappe.client.set_value', { doctype: 'Raven User', name: meRef.current.name, fieldname: { custom_status: next } }, 'POST')
        patchMe({ custom_status: next })
      } catch { /* not an employee or no HR access: nothing to sync */ }
    }
    syncLeave()
    const t = setInterval(syncLeave, 60 * 60e3) // hourly, so it switches on/off around midnight
    return () => clearInterval(t)
  }, [])

  function openReminder(r: Reminder) {
    open(r.channel_id, r.message)
    if (r.notified && !r.is_read) api('raven.api.reminders.mark_reminder_read', { message_id: r.message }, 'POST').then(loadReminders).catch(() => {})
  }

  const [allWs, setAllWs] = useState<Ws[]>([])
  // get_list returns your workspaces plus public ones; workspace_member_name is set only where you're a member.
  const loadWorkspaces = () =>
    api<Ws[]>('raven.api.workspaces.get_list').then((ws) => {
      const mine = ws.filter((w) => w.workspace_member_name)
      setAllWs(ws)
      setWorkspaces(mine)
      setWsId((cur) => (mine.some((w) => w.name === cur) ? cur : mine[0]?.name ?? null))
    })

  const loadNoteCount = () =>
    api('raven.api.notifications.get_unread_notification_message_ids')
      .then((r) => setNoteCount(Array.isArray(r) ? r.length : 0))
      .catch(() => {})

  useEffect(() => {
    loadThreadUnread()
    loadNoteCount()
    loadReminders()
    loadWorkspaces().catch(fail)
    loadPeople(true)
    loadChannels()
    loadUnread()
    // Others' status (Away, Do not disturb, 🌴 on leave…) has no realtime event: re-read it every few minutes and on focus.
    const t = setInterval(() => loadPeople(), 3 * 60e3)
    const onFocus = () => loadPeople()
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus) }
  }, [])
  const lastPeople = useRef(0)
  // Scheduled-message backup. The site's custom server script breaks automatic delivery (it fails rows as "not a
  // member"), so while the app is open we deliver due rows ourselves: Raven's send_now first (marks the row Sent),
  // else a normal send with a fixed client_id (never duplicates) and the row deleted. Runs every 30 s and on start.
  const sending = useRef(new Set<string>())
  useEffect(() => {
    const GRACE = 60e3 // give the server's own 5-minute job the first chance
    const check = async () => {
      const rows = await api<Scheduled[]>('raven.api.scheduled_message.get_scheduled_messages', {}).catch(() => [] as Scheduled[])
      for (const s of rows ?? []) {
        const due = +parseServer(s.scheduled_time)
        if (sending.current.has(s.name) || due > Date.now() || (s.status === 'Scheduled' && due + GRACE > Date.now())) continue
        sending.current.add(s.name)
        try {
          try { await api('raven.api.scheduled_message.send_now', { name: s.name }, 'POST') }
          catch {
            await api('raven.api.raven_message.send_message_with_attachments',
              { channel_id: s.channel_id, content: s.text, files: [], client_id: `sched-${s.name}`, is_reply: 0, linked_message: null, send_silently: false }, 'POST')
            await api('frappe.client.delete', { doctype: 'Raven Scheduled Message', name: s.name }, 'POST').catch(() => {})
          }
          const where = live.current.all.find((c) => c.name === s.channel_id)
          showNotification('🕒 Scheduled message sent', `${where ? live.current.label(where) : ''}${where ? ': ' : ''}${stripTags(s.text).trim().slice(0, 120)}`,
            () => open(s.channel_id), false)
        } catch { sending.current.delete(s.name) } // try again next round
        window.dispatchEvent(new Event('raven:scheduled'))
      }
    }
    check()
    const t = setInterval(check, 30e3)
    return () => clearInterval(t)
  }, [])

  // Note reminders live on this computer: check every 20 s; ones that fell due while the app was closed fire on start.
  const [noteOpen, setNoteOpen] = useState<string>()
  const [, setBlurTick] = useState(0) // sidebar/header name blur follows the 🙈 settings
  useEffect(() => {
    const bump = () => setBlurTick((n) => n + 1)
    window.addEventListener('raven:blur', bump)
    window.addEventListener('raven:prefs', bump)
    return () => { window.removeEventListener('raven:blur', bump); window.removeEventListener('raven:prefs', bump) }
  }, [])
  useEffect(() => {
    const check = () => {
      for (const n of getNotes()) {
        if (!n.remindAt || n.reminded || n.remindAt > Date.now()) continue
        updateNote(n.id, { reminded: true })
        const late = Date.now() - n.remindAt > 2 * 60e3
        showNotification(late ? '📝 Missed note reminder' : '📝 Note reminder',
          `${noteTitle(n)}${late ? ` · was due ${friendlyWhen(toServer(new Date(n.remindAt)))}` : ''}`,
          () => { setView('notes'); setThread(null); setNoteOpen(n.id) }, meRef.current.availability_status !== 'Do not disturb')
      }
    }
    check()
    const t = setInterval(check, 20e3)
    return () => clearInterval(t)
  }, [])
  // Job title, department, phone…: only the Employee records the server lets you read (usually your own and a few).
  const [employees, setEmployees] = useState<Record<string, EmployeeInfo>>({})
  useEffect(() => {
    api<(EmployeeInfo & { user_id?: string })[]>('frappe.client.get_list', {
      doctype: 'Employee', filters: [['status', '=', 'Active'], ['user_id', 'is', 'set']],
      fields: ['user_id', 'designation', 'department', 'company_email', 'cell_number', 'date_of_joining'], limit_page_length: 1000
    }).then((rows) => setEmployees(Object.fromEntries(rows.map(({ user_id, ...e }) => [user_id!, e])))).catch(() => {})
  }, [])
  function loadPeople(first = false) {
    if (!first && Date.now() - lastPeople.current < 60e3) return // focus can fire a lot
    lastPeople.current = Date.now()
    // Raven web's leave list (today's HR Attendance "On Leave"): mark those people 🌴 even if they never set a status.
    const onLeaveIds = api<string[]>('raven.api.raven_users.get_all_users_on_leave').catch(() => [] as string[])
    api('raven.api.raven_users.get_list').then(async (us: RavenUser[]) => {
      const away = new Set((await onLeaveIds) ?? [])
      setUsers(Object.fromEntries(us.map((u) => [u.name,
        away.has(u.name) && !u.custom_status?.startsWith('🌴') ? { ...u, custom_status: u.custom_status ? `🌴 On leave · ${u.custom_status}` : '🌴 On leave today' } : u])))
    }).catch(first ? fail : () => {})
    api<RavenUser>('raven.api.raven_users.get_current_raven_user').then((u) => u?.channel_groups && patchMe({ channel_groups: u.channel_groups, grouped_channels: u.grouped_channels })).catch(() => {})
    api('raven.api.user_availability.get_active_users').then((ids: string[]) => setOnline(new Set(ids))).catch(() => {})
  }

  // Realtime events.
  const live = useRef<{ all: Channel[]; label: (c: Channel) => string }>({ all: [], label: () => '' })
  useEffect(
    () =>
      window.raven.on((event, d) => {
        if (event === 'raven:unread_thread_count_updated' || event === 'thread_reply') loadThreadUnread()
        else if (event === 'raven_reminders_updated') loadReminders()
        else if (['raven_mention', 'raven_reaction_notification', 'all_notifications_read', 'message_notifications_read'].includes(event)) loadNoteCount()
        else if (event === 'raven:unread_channel_count_updated') {
          if (!d?.channel_id) return
          // Newest activity first: a new message (yours too) moves its channel or DM to the top.
          const bump = (all: Channel[]) => all.map((c) => (c.name === d.channel_id ? { ...c, last_message_timestamp: nowServer() } : c))
          if (d.sent_by === me.name) { if (d.event_type === 'new_message' || !d.event_type) { setChannels(bump); setDms(bump) } return }
          // Raven sends this same event for deletes and edits too (event_type says which). Only a new message
          // notifies; a delete just recounts unread and moves the DM back to its previous last message.
          if (d.event_type && d.event_type !== 'new_message') {
            if (d.event_type === 'message_deleted') {
              loadUnread()
              if (d.last_message_timestamp) { const back = (all: Channel[]) => all.map((c) => (c.name === d.channel_id ? { ...c, last_message_timestamp: d.last_message_timestamp } : c)); setChannels(back); setDms(back) }
            }
            return
          }
          const ch = live.current.all.find((c) => c.name === d.channel_id)
          if (!ch) {
            // Not a listed channel: either a thread, or a public channel you're not in (Raven broadcasts those to
            // everyone). get_unread_threads only returns threads you participate in, so it tells the two apart.
            api('raven.api.threads.get_unread_threads', { thread_id: d.channel_id })
              .then((r) => { if (Array.isArray(r) && r.length) { loadThreadUnread(); notify(d.channel_id, d.sent_by, d.play_sound, null) } })
              .catch(() => {})
            return
          }
          setChannels(bump); setDms(bump)
          if (d.channel_id !== openRef.current) setUnread((u) => ({ ...u, [d.channel_id]: (u[d.channel_id] ?? 0) + 1 }))
          notify(d.channel_id, d.sent_by, d.play_sound, ch)
        } else if (event === 'channel_list_updated') loadChannels()
        else if (event === 'raven:user_active_state_updated' && d?.user) {
          setOnline((s) => { const n = new Set(s); d.active ? n.add(d.user) : n.delete(d.user); return n })
        } else if (event === 'socket:connect' && d?.reconnect) { loadChannels(); loadUnread(); loadThreadUnread(); loadNoteCount(); loadReminders() }
      }),
    [users]
  )

  // Desktop notification with the actual message. Shown when the app is in the background, or — for DMs,
  // mentions and thread replies — when you're looking at another conversation. Do not disturb silences all.
  async function notify(channelId: string, sentBy: string, playSound: boolean, ch: Channel | null) {
    if (meRef.current.availability_status === 'Do not disturb') return
    const focused = document.hasFocus()
    const viewing = viewRef.current === 'channel' && (openRef.current === channelId || threadRef.current === channelId)
    if (focused && viewing) return
    let m: Msg | undefined
    try {
      // update_last_visit:false — peeking for the notification must not mark the channel read.
      const r = await api('raven.api.chat_stream.get_messages', { channel_id: channelId, limit: 1, update_last_visit: false })
      m = r.messages?.[0]
    } catch {}
    // Cheat codes play app-wide, not only in the open chat (that one plays its own; ids dedupe).
    if (m && m.owner !== me.name && document.visibilityState === 'visible') playCheat(m.name, htmlToText(m.text ?? ''))
    if (m && m.owner !== me.name) playFlash(m.name, htmlToText(m.text ?? '')) // waits for you to come back if Raven is in the background
    // A flash-only message leaves no trace: no notification, no sound, no unread badge (the server's count catches up on reload).
    if (m?.text && m.owner !== me.name && flashOnly(m.text)) {
      if (openRef.current !== channelId) setUnread((u) => ({ ...u, [channelId]: Math.max(0, (u[channelId] ?? 1) - 1) }))
      return
    }
    const mentioned = !!m?.text?.includes(`data-id="${me.name}"`)
    const important = !ch || !!ch.is_direct_message || mentioned
    if (ch?.muted && !mentioned) return // muted: only @mentions get through
    if (focused && !important) return
    const silent = !!ch?.muted && getPrefs().mutedSilent !== false // muted chat, @mention: pop-up only, no ring
    if (!silent) ringing.current.add(channelId)
    const who = (m?.is_bot_message && m.bot) || users[m?.owner ?? sentBy]?.full_name || sentBy
    const where = ch ? live.current.label(ch) : 'a thread'
    const title = mentioned ? `${who} mentioned you in ${where}` : !ch ? `${who} replied in a thread` : ch.is_direct_message ? who : `${who} in ${where}`
    const text = m ? cheatToEmoji(stripFlash(stripTags(m.text ?? ''))).trim() || (m.message_type === 'Image' ? '📷 Photo' : m.message_type === 'File' ? '📄 File' : m.message_type === 'Poll' ? '📊 Poll' : '') : ''
    const prefs = getPrefs()
    showNotification(title, (prefs.preview && text.slice(0, 200)) || 'New message', () => (ch ? open(channelId) : openThreadById(channelId)), playSound && !silent)
  }

  // Ring again (Preferences → Notifications) while a message that notified you is still unread. Only chats that
  // notified since Raven opened, not old unread ones; reading the chat (here or on the web) stops it.
  const ringing = useRef(new Set<string>())
  const unreadRef = useRef({ unread, threadUnread })
  unreadRef.current = { unread, threadUnread }
  const lastRing = useRef(Date.now())
  useEffect(() => {
    const t = setInterval(() => { // checks often so a changed setting applies right away
      const { unread: u, threadUnread: tu } = unreadRef.current
      for (const id of ringing.current) {
        const open = viewRef.current === 'channel' && (openRef.current === id || threadRef.current === id)
        const isChannel = live.current.all.some((c) => c.name === id)
        if ((open && document.hasFocus()) || (!open && !(isChannel ? u[id] : tu[id]))) ringing.current.delete(id)
      }
      const prefs = getPrefs(), every = (prefs.ringAgain ?? 30) * 1000
      if (!ringing.current.size) { lastRing.current = Date.now(); return } // the first repeat comes a full interval after the message
      if (!every || Date.now() - lastRing.current < every) return
      lastRing.current = Date.now()
      if (prefs.sound && meRef.current.availability_status !== 'Do not disturb') playTone(prefs.tone, prefs.customSound)
    }, 3000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => window.raven.view(view === 'channel' ? channelId : null), [channelId, view])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      const go = (fn: () => void) => { e.preventDefault(); fn() }
      if (mod && k === ',') go(() => setPrefsTab('appearance'))
      else if (mod && (k === '/' || k === '?')) go(() => setDialog('shortcuts'))
      else if (mod && !e.shiftKey && k === 'n') go(() => { setCollapsed((c) => ({ ...c, dm: false })); setTimeout(() => dmSearch.current?.focus(), 0) })
      else if (mod && e.shiftKey && k === 't') go(() => { setView('threads'); setThread(null) })
      else if (mod && e.shiftKey && k === 'm') go(() => { setView('activity'); setThread(null) })
      else if (mod && e.shiftKey && k === 's') go(() => { setView('later'); setThread(null) })
      else if (mod && e.shiftKey && k === 'n') go(() => { setView('notes'); setThread(null) })
      else if (mod && e.shiftKey && k === 'd') go(() => setLayout((l) => ({ ...l, pinned: !l.pinned })))
      else if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) go(() => step.current(e.key === 'ArrowDown' ? 1 : -1, e.shiftKey))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const patchMe = (patch: Partial<RavenUser>) => {
    setMe((m) => ({ ...m, ...patch }))
    setUsers((u) => ({ ...u, [me.name]: { ...u[me.name], ...patch } }))
  }
  const openUser = (id: string, anchor: DOMRect) => users[id] && setCard({ id, anchor })
  useEffect(() => window.raven.view(thread?.id ?? null, 'thread'), [thread?.id])

  // A thread is a Raven Channel whose id is the parent message id.
  async function openThread(m: Msg) {
    try {
      let id = m.name
      if (!m.is_thread) {
        const r = await api('raven.api.threads.create_thread', { message_id: m.name }, 'POST')
        id = r?.thread_id ?? m.name // create_thread returns { channel_id: <parent channel>, thread_id }
      }
      setThread({ id, parent: { ...m, is_thread: 1 } })
      setThreadUnread((u) => ({ ...u, [id]: 0 }))
    } catch (e: any) { fail(e) }
  }

  // Open a thread when we only know its id (search, activity): the id is the root message's name.
  async function openThreadById(threadId: string, focus?: string) {
    try {
      const root = await api<Msg & { channel_id: string }>('frappe.client.get', { doctype: 'Raven Message', name: threadId })
      open(root.channel_id, threadId, { id: threadId, parent: { ...root, is_thread: 1 }, focus: focus && focus !== threadId ? focus : undefined })
      setThreadUnread((u) => ({ ...u, [threadId]: 0 }))
    } catch (e: any) { fail(e) }
  }


  useEffect(() => {
    if (wsId) localStorage.setItem(LAST_WS, wsId)
  }, [wsId])
  useEffect(() => localStorage.setItem(COLLAPSED, JSON.stringify(collapsed)), [collapsed])
  // Remember where you were; on start reopen it once the channel list has loaded.
  const restored = useRef(false)
  useEffect(() => {
    if (!restored.current) return
    localStorage.setItem(LAST_OPEN, JSON.stringify({ channelId, view }))
  }, [channelId, view])
  const [netOnline, setNetOnline] = useState(navigator.onLine)
  // Sidebar pin + pane widths, remembered on this computer. th 0 = default thread width.
  const [layout, setLayout] = useState<{ sb: number; th: number; pinned: boolean; split: number }>(() => ({ sb: 260, th: 0, pinned: true, split: 20, ...JSON.parse(localStorage.getItem('raven:layout') ?? '{}') }))
  useEffect(() => localStorage.setItem('raven:layout', JSON.stringify(layout)), [layout])
  const [peek, setPeek] = useState(false) // collapsed sidebar slid out: stays until you click outside it
  const drag = (key: 'sb' | 'th') => (e: React.PointerEvent) => {
    e.preventDefault()
    const x0 = e.clientX, w0 = (e.currentTarget.parentElement as HTMLElement).offsetWidth
    const move = (ev: PointerEvent) => {
      const w = key === 'sb' ? w0 + ev.clientX - x0 : w0 - (ev.clientX - x0)
      setLayout((l) => ({ ...l, [key]: key === 'sb' ? Math.min(480, Math.max(180, w)) : Math.min(window.innerWidth * 0.6, Math.max(300, w)) }))
    }
    const up = () => { document.body.classList.remove('resizing'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    document.body.classList.add('resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  // Drag the bar between Channels and Direct messages: split = % of the sidebar height Channels may take.
  const dragSplit = (e: React.PointerEvent) => {
    e.preventDefault()
    const y0 = e.clientY, p0 = layout.split, h = (e.currentTarget.parentElement as HTMLElement).clientHeight
    const move = (ev: PointerEvent) => setLayout((l) => ({ ...l, split: Math.min(80, Math.max(8, p0 + (ev.clientY - y0) / h * 100)) }))
    const up = () => { document.body.classList.remove('resizing-v'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    document.body.classList.add('resizing-v')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  // Chats pinned to the top of the sidebar, kept on this computer. Max 5.
  const [pins, setPins] = useState<string[]>(() => JSON.parse(localStorage.getItem('raven:pins') ?? '[]'))
  useEffect(() => localStorage.setItem('raven:pins', JSON.stringify(pins)), [pins])
  const togglePin = (id: string) => setPins((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]) // limits checked by the row (pinFull)
  useEffect(() => {
    const on = () => setNetOnline(true)
    const off = () => setNetOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  const wsChannels = useMemo(
    () =>
      channels
        .filter((c) => c.workspace === wsId && !c.is_thread && !c.is_archived)
        .sort((a, b) => (b.last_message_timestamp ?? '').localeCompare(a.last_message_timestamp ?? '') || a.channel_name.localeCompare(b.channel_name)), // newest first
    [channels, wsId]
  )
  const sortedDms = useMemo(
    () => [...dms].sort((a, b) => (b.last_message_timestamp ?? '').localeCompare(a.last_message_timestamp ?? '')),
    [dms]
  )
  const all = useMemo(() => [...channels, ...dms], [channels, dms])
  const active = all.find((c) => c.name === channelId)
  const ws = workspaces.find((w) => w.name === wsId)
  useEffect(() => {
    if (restored.current || !all.length) return
    restored.current = true
    try {
      const last = JSON.parse(localStorage.getItem(LAST_OPEN) ?? 'null') as { channelId?: string; view?: typeof view } | null
      if (last?.view && last.view !== 'channel') setView(last.view)
      else if (last?.channelId && all.some((c) => c.name === last.channelId)) open(last.channelId)
    } catch {}
  }, [all])

  // Section header totals, so unread chats scrolled out of view (or in a collapsed section) aren't missed. Muted ones don't count.
  const sectionUnread = (list: Channel[]) => list.reduce((n, c) => n + (c.muted ? 0 : unread[c.name] || 0), 0)
  const dmName = (c: Channel) => {
    const u = users[c.peer_user_id ?? '']
    return c.is_self_message ? `${me.full_name} (you)` : u?.full_name ?? c.peer_user_id ?? c.channel_name
  }
  // ⌥↑/⌥↓ (Alt on Windows): previous/next conversation in sidebar order; with ⇧ only unread ones.
  step.current = (dir, unreadOnly) => {
    const order = [...channelGroups.flatMap((x) => x.list), ...ungrouped, ...pinFirst(sortedDms)].filter((c) => !unreadOnly || unread[c.name] > 0 || c.name === channelId)
    if (!order.length) return
    const i = order.findIndex((c) => c.name === channelId)
    const from = i < 0 ? (dir > 0 ? -1 : order.length) : i // not in the list: start from the top or bottom
    const next = order[(from + dir + order.length) % order.length]
    if (next && next.name !== channelId) open(next.name)
  }
  // Up to 5 direct messages and 3 channels can be pinned.
  const pinMax = (c: Channel) => (c.is_direct_message ? 5 : 3)
  const pinFull = (c: Channel) => pins.filter((id) => all.find((x) => x.name === id && !!x.is_direct_message === !!c.is_direct_message)).length >= pinMax(c)
  const chatRow = (c: Channel) => (
    <Row key={c.name} active={view === 'channel' && c.name === channelId} unread={unread[c.name]} onClick={() => open(c.name)} blur={isNameBlurred(c.name)}
      draft={!!drafts[c.name]} muted={!!c.muted}
      groupMenu={c.is_direct_message ? undefined : { current: groupOf(c.name), groups: groups.map((g) => g.group_name), onMove: (g) => moveToGroup(c.name, g), onNew: () => newGroup(c.name) }}
      pin={{ on: pins.includes(c.name), full: pinFull(c), max: `${pinMax(c)} ${c.is_direct_message ? 'chats' : 'channels'}`, onToggle: () => togglePin(c.name) }}
      icon={c.is_direct_message
        ? <span className="presence-wrap"><Avatar name={dmName(c)} image={users[c.peer_user_id ?? '']?.user_image} status={users[c.peer_user_id ?? '']?.custom_status} />
          <i className={`presence ${presenceClass(online.has(c.peer_user_id ?? ''), users[c.peer_user_id ?? '']?.availability_status)}`} /></span>
        : <span className="hash">{c.type === 'Private' ? '🔒' : '#'}</span>}
      label={c.is_direct_message ? dmName(c) : c.channel_name} hint={c.is_direct_message ? users[c.peer_user_id ?? '']?.custom_status : undefined} />
  )
  // Pinned chats go to the top of their own section, in the order they were pinned.
  // Channel groups. Saved to your Raven User (personal, synced with Raven web); the sidebar updates before the save returns.
  // Group save errors show for ~4 s, then fade out (CSS) and go away.
  const [groupErr, setGroupErr] = useState<{ text: string; id: number } | null>(null)
  const flashGroupErr = (text: string) => setGroupErr({ text, id: Date.now() })
  useEffect(() => { if (!groupErr) return; const t = setTimeout(() => setGroupErr(null), 4000); return () => clearTimeout(t) }, [groupErr])
  const [nameDlg, setNameDlg] = useState<{ title: string; initial?: string; onSave: (name: string) => void } | null>(null)
  const groups = me.channel_groups ?? []
  const grouped = me.grouped_channels ?? []
  const groupOf = (id: string) => grouped.find((r) => r.channel_id === id && groups.some((g) => g.group_name === r.channel_group))?.channel_group
  async function saveGroups(channel_groups: Group[], grouped_channels: Grouped[]) {
    const before = { channel_groups: groups, grouped_channels: grouped }
    patchMe({ channel_groups, grouped_channels })
    try {
      await api('frappe.client.set_value', { doctype: 'Raven User', name: me.name, fieldname: { channel_groups, grouped_channels } }, 'POST')
    } catch (e: any) {
      patchMe(before)
      // Raven names each grouped-channel row after the channel, site-wide: once anyone groups a channel, nobody else can.
      const taken = /Raven Grouped Channels (.+) already exists/.exec(e.message)?.[1]
      flashGroupErr(taken ? `Couldn’t move “${all.find((c) => c.name === taken)?.channel_name ?? taken}”: someone else already has it in one of their groups, and Raven only allows that once per channel. Ask your admin to fix Raven’s grouping.`
        : `Couldn’t save channel groups: ${e.message}`)
    }
  }
  const groupNameError = (name: string, except?: string) => {
    const n = name.toLowerCase()
    if (n === 'favorites') return '“Favorites” is reserved by Raven – pick another name.'
    return groups.some((g) => g.group_name.toLowerCase() === n && g.group_name !== except) ? 'You already have a group with this name.' : ''
  }
  const moveToGroup = (id: string, group: string | null) => {
    const row = grouped.find((r) => r.channel_id === id)
    const rest = grouped.filter((r) => r.channel_id !== id)
    saveGroups(groups, group ? [...rest, { ...row, channel_id: id, channel_group: group }] : rest)
  }
  const newGroup = (id?: string) => setNameDlg({ title: 'New channel group', onSave: (name) => {
    const gs = [...groups, { group_name: name, sort_by: 'Alphabetical Order' }]
    const row = id ? grouped.find((r) => r.channel_id === id) : undefined
    saveGroups(gs, id ? [...grouped.filter((r) => r.channel_id !== id), { ...row, channel_id: id, channel_group: name }] : grouped)
  } })
  const renameGroup = (old: string) => setNameDlg({ title: 'Rename group', initial: old, onSave: (name) => {
    saveGroups(groups.map((g) => g.group_name === old ? { ...g, group_name: name } : g), grouped.map((r) => r.channel_group === old ? { ...r, channel_group: name } : r))
    setCollapsed((c) => ({ ...c, [`g:${name}`]: !!c[`g:${old}`] }))
  } })
  const deleteGroup = (name: string) => saveGroups(groups.filter((g) => g.group_name !== name), grouped.filter((r) => r.channel_group !== name))
  const sortGroup = (name: string, sort_by: string) => saveGroups(groups.map((g) => g.group_name === name ? { ...g, sort_by } : g), grouped)
  const pinFirst = (list: Channel[]) => [...list.filter((c) => pins.includes(c.name)).sort((a, b) => pins.indexOf(a.name) - pins.indexOf(b.name)), ...list.filter((c) => !pins.includes(c.name))]
  const byRecent = (a: Channel, b: Channel) => (b.last_message_timestamp ?? '').localeCompare(a.last_message_timestamp ?? '')
  const channelGroups = groups.map((g) => {
    const list = wsChannels.filter((c) => groupOf(c.name) === g.group_name)
    return { g, list: pinFirst(g.sort_by === RECENT ? list : [...list].sort((a, b) => a.channel_name.localeCompare(b.channel_name))) }
  }).filter((x) => x.list.length) // like Raven web: a group with no channels in this workspace isn't shown
  const ungrouped = pinFirst(wsChannels.filter((c) => !groupOf(c.name)))
  const dmQl = dmQ.trim().toLowerCase()
  const matchesQ = (...texts: (string | undefined)[]) => texts.some((t) => t?.toLowerCase().includes(dmQl))
  const dmMatches = dmQl ? sortedDms.filter((c) => matchesQ(dmName(c), c.peer_user_id)) : sortedDms
  const newPeople = dmQl ? (() => {
    const hasDm = new Set(dms.map((c) => c.peer_user_id))
    return Object.values(users).filter((u) => u.type !== 'Bot' && u.enabled !== 0 && u.name !== me.name && !hasDm.has(u.name) && matchesQ(u.full_name, u.name))
      .sort((a, b) => a.full_name.localeCompare(b.full_name)).slice(0, 8)
  })() : []
  const open = (id: string, messageId?: string, withThread: { id: string; parent: Msg; focus?: string } | null = null) => {
    const ch = live.current.all.find((c) => c.name === id) // live ref: notification handlers hold stale closures
    if (!ch && !withThread) return void openThreadById(id, messageId) // not a listed channel → a thread
    setView('channel')
    setThread(withThread)
    if (ch?.workspace && !ch.is_direct_message && ch.workspace !== wsId) setWsId(ch.workspace)
    setJump(messageId)
    setChannelId(id)
    setUnread((u) => ({ ...u, [id]: 0 })) // step 3: get_messages marks it read on the server
  }
  // Dock badge counts only listed channels/DMs (thread unread events would otherwise inflate it).
  useEffect(() => window.raven.setBadge(all.reduce((n, c) => n + (c.muted ? 0 : unread[c.name] || 0), 0)), [unread, all])
  async function toggleMute(c: Channel) {
    if (!c.member_id) return
    const muted = c.muted ? 0 : 1
    const patch = (list: Channel[]) => list.map((x) => (x.name === c.name ? { ...x, muted: muted as 0 | 1 } : x))
    setChannels(patch); setDms(patch) // optimistic
    try { await api('frappe.client.set_value', { doctype: 'Raven Channel Member', name: c.member_id, fieldname: { muted } }, 'POST') }
    catch (e: any) { setError(e.message); loadChannels() }
  }
  live.current = { all, label: (c) => (c.is_direct_message ? dmName(c) : `#${c.channel_name}`) }
  // A #channel tag in a message: open it if you're a member (Raven lists only those).
  const openChannelTag = (id: string) => live.current.all.some((c) => c.name === id) ? open(id) : setError('You’re not a member of that channel.')
  // Open (or create) the DM with a user.
  async function openPerson(userId: string) {
    const dm = dms.find((c) => c.peer_user_id === userId || (userId === me.name && c.is_self_message))
    if (dm) return open(dm.name)
    try {
      const id = await api<string>('raven.api.raven_channel.create_direct_message_channel', { user_id: userId }, 'POST')
      await loadChannels()
      open(id)
    } catch (e: any) { fail(e) }
  }
  const channelLabel = (id: string) => {
    const c = all.find((x) => x.name === id)
    return c ? live.current.label(c) : ''
  }
  // Forward targets: channels of every workspace, then people (forward_message opens the DM).
  const destinations = useMemo(() => [
    ...channels.filter((c) => !c.is_thread && !c.is_archived).map((c) => ({ id: c.name, label: c.channel_name, type: 'Channel' as const, icon: c.type === 'Private' ? '🔒' : '#' })),
    ...Object.values(users).filter((u) => u.type !== 'Bot' && u.enabled !== 0).map((u) => ({ id: u.name, label: u.name === me.name ? `${u.full_name} (you)` : u.full_name, type: 'User' as const, image: u.user_image }))
  ], [channels, users])
  const threadBadge = Object.values(threadUnread).filter((n) => n > 0).length
  const toggle = (k: string) => setCollapsed((c) => ({ ...c, [k]: !c[k] }))

  return (
    <div className={`shell ${layout.pinned ? '' : `sb-float ${peek ? 'peek' : ''}`}`}
      onMouseDown={peek ? (e) => { if (!(e.target as HTMLElement).closest('.sidebar, .rail')) setPeek(false) } : undefined} style={{ '--sbw': `${layout.sb}px`, gridTemplateColumns: `var(--rail-w) ${layout.pinned ? `${layout.sb}px ` : ''}minmax(0, 1fr)${thread && view === 'channel' ? ` ${layout.th ? `${layout.th}px` : 'minmax(320px, 38%)'}` : ''}` } as React.CSSProperties}>
      <div className="titlebar">
        <Search scope={ws?.workspace_name ?? ws?.name ?? 'Raven'} channels={all} users={users} label={live.current.label}
          onChannel={(id) => open(id)} onPerson={openPerson} onMessage={(c, m) => open(c, m)} />
        <span className={`net-pill ${netOnline && !serverDown ? 'on' : 'off'}`} role="status"
          title={netOnline ? 'Connected' : 'No internet – messages you send wait and go out automatically when you’re back online'}>
          <i />{netOnline && !serverDown ? 'Online' : 'Offline'}</span>
      </div>
      <nav className="rail" aria-label="Workspaces" onMouseEnter={() => !layout.pinned && setPeek(true)}>
        {workspaces.map((w) => (
          <button key={w.name} className={`ws ${w.name === wsId ? 'active' : ''}`} title={w.workspace_name ?? w.name} onClick={() => { setWsId(w.name); setChannelId(null) }}>
            <Avatar name={w.workspace_name ?? w.name} image={w.logo} size={36} />
          </button>
        ))}
        <button className="ws-add" onClick={() => setDialog('workspaces')} title="Browse workspaces" aria-label="Browse workspaces">＋</button>
        <div className="spacer" />
        <div className="me">
          <button className="me-btn" onClick={() => setMenu((m) => !m)} aria-label="Your profile">
            <span className="presence-wrap rail-me">
              <Avatar name={me.full_name} image={me.user_image} size={36} />
              <i className={`presence ${presenceClass(true, me.availability_status)}`} />
            </span>
          </button>
          {menu && (
            <ProfileMenu me={me} onClose={() => setMenu(false)} onLogout={onLogout} onSwitch={() => onLogout(true)} onChange={patchMe}
              onPrefs={(tab) => { setMenu(false); setPrefsTab(tab) }} />
          )}
        </div>
      </nav>

      <aside className="sidebar">
        <header className="sb-head">
          <div className="sb-ws-row">
            <div className="sb-ws-name">{ws?.workspace_name ?? ws?.name ?? 'Raven'}</div>
            <button className={`sb-pin ${layout.pinned ? 'on' : ''}`} onClick={() => { setPeek(false); setLayout((l) => ({ ...l, pinned: !l.pinned })) }}
              title={layout.pinned ? `Collapse sidebar (${kbd('⌘⇧D')}) – it slides out when you point at the left edge` : `Pin sidebar open (${kbd('⌘⇧D')})`}
              aria-label={layout.pinned ? 'Collapse sidebar' : 'Pin sidebar'}>📌</button>
          </div>
          {window.raven.server() && <button className="sb-url" title="Open Raven in your browser" onClick={() => window.open(`${window.raven.server()}/raven`)}>
            {window.raven.server().replace(/^https?:\/\//, '')}</button>}
        </header>
        <div className="col-resize right" onPointerDown={drag('sb')} onDoubleClick={() => setLayout((l) => ({ ...l, sb: 260 }))} title="Drag to resize · double-click to reset" />
        <div className="sb-scroll">
          <ErrorNote text={error} />
          {groupErr && <div key={groupErr.id} className="sb-error sb-flash" role="status">{groupErr.text}</div>}
          <div className="sb-nav">
            <Row active={view === 'threads'} unread={threadBadge} onClick={() => { setView('threads'); setThread(null) }} icon={<Icon name="thread" size={16} />} label="Threads" />
            <Row active={view === 'later'} onClick={() => { setView('later'); setThread(null) }} icon={<Icon name="bookmark" size={16} />} label="Later" />
            <Row active={view === 'reminders'} unread={reminders.filter((r) => r.notified && !r.is_read).length} onClick={() => { setView('reminders'); setThread(null) }} icon={<Icon name="clock" size={16} />} label="Reminders" />
            <Row active={view === 'notes'} onClick={() => { setView('notes'); setThread(null) }} icon={<Icon name="note" size={16} />} label="Notes" />
            <Row active={view === 'activity'} unread={noteCount} onClick={() => { setView('activity'); setThread(null) }} icon={<Icon name="bell" size={16} />} label="Activity" />
          </div>
          <Section title="Channels" share={!collapsed.dm ? layout.split : undefined} open={!collapsed.ch} onToggle={() => toggle('ch')} unread={sectionUnread(wsChannels)}
            action={wsId ? <>
              <button className="sb-add" onClick={() => newGroup()} title="New channel group" aria-label="New channel group"><Icon name="folder" size={14} /></button>
              <button className="sb-add" onClick={() => setDialog('create')} title="Create a channel" aria-label="Create a channel">＋</button>
            </> : null}>
            {channelGroups.map(({ g, list }) => {
              const shut = !!collapsed[`g:${g.group_name}`]
              return (
                <div key={g.group_name} className="sb-group">
                  <GroupHead name={g.group_name} open={!shut} unread={sectionUnread(list)} recent={g.sort_by === RECENT} onToggle={() => toggle(`g:${g.group_name}`)}
                    onRename={() => renameGroup(g.group_name)} onDelete={() => deleteGroup(g.group_name)} onSort={(r) => sortGroup(g.group_name, r ? RECENT : 'Alphabetical Order')} />
                  {(shut ? list.filter((c) => c.name === channelId) : list).map(chatRow)}
                </div>
              )
            })}
            {channelGroups.length > 0 && ungrouped.length > 0 && <div className="sb-group-sep" />}
            {ungrouped.map(chatRow)}
          </Section>
          {!collapsed.ch && !collapsed.dm && <div className="sb-split" onPointerDown={dragSplit} onDoubleClick={() => setLayout((l) => ({ ...l, split: 20 }))}
            title="Drag to resize Channels / Direct messages · double-click to reset" />}
          <Section title="Direct messages" open={!collapsed.dm} onToggle={() => toggle('dm')} unread={sectionUnread(sortedDms)}>
            <div className="sb-search">
              <input ref={dmSearch} value={dmQ} placeholder={`Find or start a chat…  ${kbd('⌘N')}`} aria-label="Find or start a direct message"
                onChange={(e) => setDmQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setDmQ('')
                  if (e.key === 'Enter' && dmQ.trim()) {
                    const first = dmMatches[0] ?? newPeople[0]
                    if (first) { setDmQ(''); 'peer_user_id' in first ? open(first.name) : openPerson(first.name) }
                  }
                }} />
            </div>
            {(dmQl ? dmMatches : pinFirst(dmMatches)).map(chatRow)}
            {newPeople.length > 0 && <div className="sb-hint">Start a new chat</div>}
            {newPeople.map((u) => (
              <Row key={u.name} active={false} onClick={() => { setDmQ(''); openPerson(u.name) }}
                icon={<span className="presence-wrap"><Avatar name={u.full_name} image={u.user_image} status={u.custom_status} />
                  <i className={`presence ${presenceClass(online.has(u.name), u.availability_status)}`} /></span>}
                label={u.full_name} />
            ))}
            {dmQ.trim() && !dmMatches.length && !newPeople.length && <div className="sb-hint">No one matches “{dmQ.trim()}”</div>}
          </Section>
        </div>
      </aside>

      <main className="main">
        {view === 'threads' ? (
          <>
            <header className="ch-head"><h2 className="h-icon"><Icon name="thread" size={20} /> Threads</h2></header>
            <ThreadsView workspace={wsId} users={users} unread={threadUnread} channelLabel={channelLabel}
              onOpen={(t: ThreadRow) => open(t.channel_id, t.thread_message_id, {
                id: t.name,
                parent: { name: t.thread_message_id, owner: t.owner, creation: t.creation, message_type: t.message_type as Msg['message_type'], text: t.text, file: t.file, is_thread: 1 }
              })} />
          </>
        ) : view === 'notes' ? (
          <>
            <header className="ch-head"><h2 className="h-icon"><Icon name="note" size={20} /> Notes</h2></header>
            <NotesView openId={noteOpen} />
          </>
        ) : view === 'later' ? (
          <>
            <header className="ch-head"><h2 className="h-icon"><Icon name="bookmark" size={20} /> Later</h2></header>
            <LaterView users={users} channelLabel={channelLabel} onOpen={(m) => open(m.channel_id, m.name)} />
          </>
        ) : view === 'reminders' ? (
          <>
            <header className="ch-head"><h2 className="h-icon"><Icon name="clock" size={20} /> Reminders</h2></header>
            <RemindersView rows={reminders} users={users} channelLabel={channelLabel} onOpen={openReminder} onChanged={loadReminders} />
          </>
        ) : view === 'activity' ? (
          <>
            <header className="ch-head"><h2 className="h-icon"><Icon name="bell" size={20} /> Activity</h2></header>
            <ActivityView users={users} channelLabel={channelLabel} onChanged={loadNoteCount}
              onOpen={(n) => (n.is_thread ? openThreadById(n.channel_id, n.message_id) : open(n.channel_id, n.message_id))} />
          </>
        ) : active ? (
          <>
            <header className={`ch-head ${isNameBlurred(active.name) ? 'name-blur' : ''}`}>
              {active.is_direct_message
                ? (() => {
                    const peer = users[active.peer_user_id ?? '']
                    const on = online.has(active.peer_user_id ?? '')
                    return (
                      <button className="ch-title dm-title" title="View profile" disabled={!peer}
                        onClick={(e) => peer && setCard({ id: peer.name, anchor: e.currentTarget.getBoundingClientRect() })}>
                        <h2>{dmName(active)}</h2>
                        {peer && <span className="dm-status muted">
                          <i className={`presence inline ${presenceClass(on, peer.availability_status)}`} />{presenceLabel(on, peer.availability_status)}
                          {peer.custom_status && <> · <span className={onLeave(peer.custom_status) ? 'dm-leave' : ''}>{peer.custom_status}</span></>}
                        </span>}
                      </button>
                    )
                  })()
                : <button className="ch-title" onClick={() => setDialog('about')} title="Channel details"><h2>{`${active.type === 'Private' ? '🔒' : '#'} ${active.channel_name}`} <span className="caret-down">⌄</span></h2></button>}
              {active.channel_description && <span className="muted ch-desc">{active.channel_description}</span>}
              <button className={`ch-members ${active.is_direct_message ? 'first' : ''}`} onClick={() => setDialog('pins')} title="Pinned messages">📌 {(active.pinned_messages_string ?? '').split('\n').filter(Boolean).length || ''}</button>
              {!active.is_direct_message && <button className="ch-members" onClick={() => setDialog('members')} title="Members">👥 Members</button>}
              {active.member_id && <button className="ch-members" onClick={() => toggleMute(active)} aria-pressed={!!active.muted}
                title={active.muted ? 'Unmute: get notified again' : 'Mute: no notifications or badge, except @mentions'}>{active.muted ? '🔕 Muted' : '🔔'}</button>}
              <BlurToggle channelId={active.name} />
            </header>
            <MessagePane key={active.name + (jump ?? '')} focusMessage={jump} channelId={active.name} selfChat={!!active.is_self_message} onJump={(id) => open(active.name, id)} users={users} me={me} onOpenThread={openThread} onOpenUser={openUser} onOpenChannel={openChannelTag} allowPolls={!active.is_direct_message}
              pinned={active.pinned_messages_string ?? ''} onPinsChanged={loadChannels}
              onMarkedUnread={(n) => setUnread((u) => ({ ...u, [active.name]: n }))}
              destinations={destinations}
              placeholder={active.is_direct_message ? dmName(active) : `#${active.channel_name}`} />
          </>
        ) : (
          <div className="ch-body muted">Select a channel or a direct message.</div>
        )}
      </main>

      {active && (dialog === 'about' || dialog === 'members') && (
        <ChannelDetails channel={active} me={me.name} users={users} online={online} initialTab={dialog} onClose={() => setDialog(null)}
          onChanged={loadChannels} onLeft={() => { setDialog(null); setChannelId(null); loadChannels() }} />
      )}
      {active && dialog === 'pins' && (
        <PinnedMessages channelId={active.name} pinned={active.pinned_messages_string ?? ''} users={users}
          onJump={(id) => open(active.name, id)} onChanged={loadChannels} onClose={() => setDialog(null)} />
      )}
      {dialog === 'shortcuts' && (
        <div className="modal-bg" onClick={() => setDialog(null)} onKeyDown={(e) => e.key === 'Escape' && setDialog(null)}>
          <div className="modal modal-wide" role="dialog" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
            <div className="modal-top"><h3>⌨️ Keyboard shortcuts</h3><button className="thread-close" autoFocus onClick={() => setDialog(null)} aria-label="Close">✕</button></div>
            <div className="shortcuts">
              {SHORTCUTS.map(([group, rows]) => (
                <section key={group}>
                  <div className="sr-title">{group}</div>
                  {rows.map(([keys, what]) => <div key={keys} className="shortcut"><span>{what}</span><kbd>{kbd(keys)}</kbd></div>)}
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
      {dialog === 'workspaces' && (
        <WorkspacesDialog workspaces={allWs} onClose={() => setDialog(null)} onChanged={() => { loadWorkspaces().catch(fail); loadChannels() }} />
      )}
      {dialog === 'create' && wsId && (
        <CreateChannel workspace={wsId} onClose={() => setDialog(null)}
          onCreated={async (id) => { setDialog(null); await loadChannels(); open(id) }} />
      )}

      <Banners />
      {nameDlg && <GroupNameDialog title={nameDlg.title} initial={nameDlg.initial} check={(n) => groupNameError(n, nameDlg.initial)} onSave={nameDlg.onSave} onClose={() => setNameDlg(null)} />}
      {prefsTab && <Preferences me={me} initialTab={prefsTab} onMeChange={patchMe} onClose={() => setPrefsTab(null)} />}
      {card && users[card.id] && (
        <UserCard user={card.id === me.name ? { ...users[card.id], ...me } : users[card.id]} online={online.has(card.id) || card.id === me.name} anchor={card.anchor} isMe={card.id === me.name} info={employees[card.id]} onClose={() => setCard(null)}
          onMessage={() => { setCard(null); openPerson(card.id) }} />
      )}

      {thread && active && view === 'channel' && (
        <aside className="thread" aria-label="Thread">
          <div className="col-resize left" onPointerDown={drag('th')} onDoubleClick={() => setLayout((l) => ({ ...l, th: 0 }))} title="Drag to resize · double-click to reset" />
          <header className="ch-head">
            <h2>Thread</h2>
            <span className="muted ch-desc">{active.is_direct_message ? dmName(active) : `#${active.channel_name}`}</span>
            <button className="thread-close" onClick={() => setThread(null)} aria-label="Close thread">✕</button>
          </header>
          <MessagePane key={thread.id + (thread.focus ?? '')} focusMessage={thread.focus} channelId={thread.id} users={users} me={me} parent={thread.parent} placeholder="thread" destinations={destinations} onOpenUser={openUser} onOpenChannel={openChannelTag} allowPolls={!active.is_direct_message} privacyKey={active.name} />
        </aside>
      )}
    </div>
  )
}

// Sections size to their content; share (%) caps Channels while both are open, and DMs take the rest down to the bottom.
// Privacy blur (👁 next to 🔔): a small menu to blur this chat, with a tick to apply it to every chat.
function BlurToggle({ channelId }: { channelId: string }) {
  const read = () => ({ all: !!getPrefs().blurAll, chat: blurredChats().includes(channelId), names: !!getPrefs().blurNames })
  const [s, setS] = useState(read)
  const [menu, setMenu] = useState<DOMRect | null>(null)
  useEffect(() => {
    const sync = () => setS(read())
    sync()
    window.addEventListener('raven:blur', sync)
    window.addEventListener('raven:prefs', sync)
    return () => { window.removeEventListener('raven:blur', sync); window.removeEventListener('raven:prefs', sync) }
  }, [channelId])
  const on = s.all || s.chat
  const names = s.names
  return (
    <>
      <button className={`ch-members blur-btn ${on ? 'on' : ''}`} aria-pressed={on} aria-haspopup="menu"
        title={on ? 'Privacy blur is on' : 'Privacy blur: hide messages until you hover over them'}
        onClick={(e) => setMenu(menu ? null : e.currentTarget.getBoundingClientRect())}>
        <Icon name={on ? 'eyeOff' : 'eye'} size={16} />{on && <span> Blurred</span>}
      </button>
      {menu && (
        <>
          <div className="menu-backdrop" onClick={() => setMenu(null)} />
          <div className="menu blur-menu" role="menu" style={{ top: menu.bottom + 6, left: Math.min(menu.right - 260, window.innerWidth - 268), bottom: 'auto' }}
            onKeyDown={(e) => e.key === 'Escape' && setMenu(null)}>
            <div className="mention-title muted">🙈 Privacy blur</div>
            <label className="check-row blur-row">
              <input type="checkbox" autoFocus checked={s.chat || s.all} disabled={s.all} onChange={() => toggleBlur(channelId)} /> Blur this chat
            </label>
            <label className="check-row blur-row">
              <input type="checkbox" checked={s.all} onChange={(e) => savePrefs({ blurAll: e.target.checked })} /> Apply to all chats
            </label>
            <div className="blur-sub muted">What to blur</div>
            <label className="check-row blur-row">
              <input type="radio" name="blur-what" checked={!names} onChange={() => savePrefs({ blurNames: false })} /> Messages only
            </label>
            <label className="check-row blur-row">
              <input type="radio" name="blur-what" checked={names} onChange={() => savePrefs({ blurNames: true })} /> Messages and names
              <span className="muted"> (sidebar, header, senders)</span>
            </label>
            <p className="muted blur-hint">Hover over a message or name for a moment to read it.</p>
          </div>
        </>
      )}
    </>
  )
}

function Section({ title, share, open, onToggle, action, unread = 0, children }: { title: string; share?: number; open: boolean; onToggle: () => void; action?: React.ReactNode; unread?: number; children: React.ReactNode }) {
  return (
    <section className={`sb-section ${open ? 'open' : ''}`} style={open && share ? { maxHeight: `${share}%`, flexShrink: 0 } : undefined}>
      <div className="sb-title-row">
        <button className="sb-title" onClick={onToggle} aria-expanded={open}>
          <span className={`caret ${open ? 'open' : ''}`} aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 12 12"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span> {title}
          {unread > 0 && <span className="badge sb-title-badge" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>}
        </button>
        {action}
      </div>
      {open && <div className="sb-list">{children}</div>}
    </section>
  )
}

// A channel group's header inside Channels: click to fold, right-click (or ⋯) to rename, sort or delete.
function GroupHead({ name, open, unread, recent, onToggle, onRename, onDelete, onSort }: {
  name: string; open: boolean; unread: number; recent: boolean; onToggle: () => void; onRename: () => void; onDelete: () => void; onSort: (recent: boolean) => void
}) {
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null)
  const pick = (fn: () => void) => () => { setCtx(null); fn() }
  return (
    <div className="sb-group-head" onContextMenu={(e) => { e.preventDefault(); setCtx({ x: e.clientX, y: Math.min(e.clientY, window.innerHeight - 190) }) }}>
      <button className="sb-group-title" onClick={onToggle} aria-expanded={open}>
        <span className={`caret ${open ? 'open' : ''}`} aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 12 12"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
        <span className="sb-group-name">{name}</span>
        {!open && unread > 0 && <span className="badge sb-title-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      <button className="sb-group-more" title="Group options" aria-label={`Options for ${name}`}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setCtx({ x: r.left, y: Math.min(r.bottom + 4, window.innerHeight - 190) }) }}>⋯</button>
      {ctx && <>
        <div className="menu-backdrop" onClick={() => setCtx(null)} onContextMenu={(e) => { e.preventDefault(); setCtx(null) }} />
        <div className="menu row-ctx" role="menu" style={{ left: ctx.x, top: ctx.y }} onKeyDown={(e) => e.key === 'Escape' && setCtx(null)}>
          <button role="menuitem" autoFocus onClick={pick(onRename)}>✏️ Rename group</button>
          <div className="row-ctx-sep" />
          <div className="row-ctx-label">Sort channels</div>
          <button role="menuitemradio" aria-checked={!recent} onClick={pick(() => onSort(false))}>{!recent ? '✓' : '\u2003'} A → Z</button>
          <button role="menuitemradio" aria-checked={recent} onClick={pick(() => onSort(true))}>{recent ? '✓' : '\u2003'} Recent activity</button>
          <div className="row-ctx-sep" />
          <button role="menuitem" className="danger" onClick={pick(onDelete)}>🗑 Delete group <span className="muted">(channels stay)</span></button>
        </div>
      </>}
    </div>
  )
}

function Row({ active, unread = 0, icon, label, hint, draft, muted, blur, pin, groupMenu, onClick }: {
  active: boolean; unread?: number; icon: React.ReactNode; label: string; hint?: string; draft?: boolean; muted?: boolean; blur?: boolean; onClick: () => void
  pin?: { on: boolean; full: boolean; max: string; onToggle: () => void }
  groupMenu?: { current?: string; groups: string[]; onMove: (group: string | null) => void; onNew: () => void }
}) {
  const row = (
    <button className={`row ${active ? 'active' : ''} ${unread && !muted ? 'unread' : ''} ${muted ? 'muted' : ''} ${blur ? 'name-blur' : ''}`} onClick={onClick} title={blur ? undefined : hint || undefined}>
      <span className="row-icon">{icon}</span>
      <span className="row-label">{label}{hint && <span className="row-hint"> {hint.split(' ')[0]}</span>}</span>
      {pin?.on && <span className="row-pinned" title="Pinned">📌</span>}
      {draft && !active && <span className="row-draft" title="Draft">✎</span>}
      {muted && <span className="row-draft" title="Muted">🔕</span>}
      {unread > 0 && <span className="badge">{unread}</span>}
    </button>
  )
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null)
  const [warn, setWarn] = useState<{ x: number; y: number } | null>(null) // "max 5 pins" bubble
  useEffect(() => { if (!warn) return; const t = setTimeout(() => setWarn(null), 2500); return () => clearTimeout(t) }, [warn])
  if (!pin) return row
  const blocked = !pin.on && pin.full
  const tryPin = (at: { x: number; y: number }) => blocked ? setWarn(at) : pin.onToggle()
  const at = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.right + 8, y: r.top + r.height / 2 } }
  return (
    <div className={`row-wrap ${pin.on ? 'pinned' : ''}`} onContextMenu={(e) => { e.preventDefault(); setCtx({ x: e.clientX, y: Math.max(8, Math.min(e.clientY, window.innerHeight - (groupMenu ? 130 + 34 * groupMenu.groups.length : 60))) }) }}>
      {row}
      {ctx && <>
        <div className="menu-backdrop" onClick={() => setCtx(null)} onContextMenu={(e) => { e.preventDefault(); setCtx(null) }} />
        <div className="menu row-ctx" role="menu" style={{ left: ctx.x, top: ctx.y }} onKeyDown={(e) => e.key === 'Escape' && setCtx(null)}>
          <button role="menuitem" autoFocus className={blocked ? 'blocked' : ''}
            onClick={(e) => { const p = at(e.currentTarget); setCtx(null); tryPin(p) }}>
            📌 {pin.on ? 'Unpin from top' : 'Pin to top'}</button>
          {groupMenu && <>
            <div className="row-ctx-sep" />
            <div className="row-ctx-label">Move to group</div>
            {groupMenu.groups.filter((g) => g !== groupMenu.current).map((g) => (
              <button key={g} role="menuitem" onClick={() => { setCtx(null); groupMenu.onMove(g) }}>📁 {g}</button>
            ))}
            <button role="menuitem" onClick={() => { setCtx(null); groupMenu.onNew() }}>＋ New group…</button>
            {groupMenu.current && <button role="menuitem" onClick={() => { setCtx(null); groupMenu.onMove(null) }}>↩ Remove from “{groupMenu.current}”</button>}
          </>}
        </div>
      </>}
      <button className={`row-pin ${blocked ? 'blocked' : ''}`} onClick={(e) => tryPin(at(e.currentTarget))}
        title={pin.on ? 'Unpin' : blocked ? `You can pin up to ${pin.max}` : 'Pin to top'}
        aria-label={pin.on ? `Unpin ${label}` : `Pin ${label}`}>📌</button>
      {warn && <div className="pin-warn" role="alert" style={{ left: warn.x, top: warn.y }}>You can pin up to {pin.max} max – unpin one first</div>}
    </div>
  )
}

// In-app notifications, used when the OS refuses to show them.
function Banners() {
  const [items, setItems] = useState<Banner[]>([])
  useEffect(() => {
    const add = (e: Event) => {
      const b = (e as CustomEvent<Banner>).detail
      setItems((cur) => [...cur.slice(-2), b])
      setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== b.id)), 8000)
    }
    window.addEventListener('raven:banner', add)
    return () => window.removeEventListener('raven:banner', add)
  }, [])
  const close = (id: string) => setItems((cur) => cur.filter((x) => x.id !== id))
  return (
    <div className="banners" aria-live="polite">
      {items.map((b) => (
        <div key={b.id} className="banner">
          <button className="banner-main" onClick={() => { close(b.id); b.onClick() }}><b>{b.title}</b><span>{b.body}</span></button>
          <button className="banner-x" onClick={() => close(b.id)} aria-label="Dismiss">✕</button>
        </div>
      ))}
    </div>
  )
}
