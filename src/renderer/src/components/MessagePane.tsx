import { KeyboardEvent, useEffect, useRef, useState } from 'react'
import { api, fileUrl, NET_ERR } from '../lib/api'
import Avatar, { LeaveIcon } from './Avatar'
import { CreatePoll, PollCard } from './Poll'
import EmojiPicker, { PickedEmoji } from './EmojiPicker'
import StandupCard, { STANDUP_LINK, standupDone } from './Standup'
import { addNote } from '../lib/noteStore'
import { isBlurred } from '../lib/blur'
import { LinkPreviews, Preview } from './LinkPreview'
import ForwardDialog, { Destination } from './Forward'
import { htmlToText, sanitize, stripTags } from '../lib/html'
import { fmtDay, fmtTime, nowServer, parseServer, toServer } from '../lib/format'
import RichInput, { FormatKind, RichHandle } from './RichInput'
import { kbd } from '../lib/keys'
import { searchEmoji } from '../lib/emojiSearch'
import { CHEATS, cheatToEmoji, flashHtml, flashOnly, playCheat, playFlash, stripFlash } from '../lib/cheats'
import Icon from './Icon'
import { DEFAULT_QUICK, getPrefs } from '../lib/prefs'
import { getDrafts, saveDraft } from '../lib/drafts'
import { fmtWhen, friendlyWhen, REMIND_PRESETS, Scheduled, ScheduledDialog, schedulePresets, sendScheduledNow, WhenMenu } from './Reminders'
import ErrorNote from './ErrorNote'
import { toggleReaction } from '../lib/reactions'

export type Msg = {
  name: string
  owner: string
  creation: string
  message_type: 'Text' | 'Image' | 'File' | 'Poll' | 'System'
  text?: string
  file?: string
  file_thumbnail?: string
  message_batch_id?: string
  message_reactions?: string
  is_reply?: 0 | 1
  is_thread?: 0 | 1
  _liked_by?: string // JSON list of users who saved it (frappe likes)
  links?: string // newline-joined raw URLs found in the message (server-side)
  hide_link_preview?: 0 | 1
  is_forwarded?: 0 | 1
  linked_message?: string | null
  replied_message_details?: string
  is_edited?: 0 | 1
  is_bot_message?: 0 | 1
  bot?: string
  link_doctype?: string | null // ERP document attached to the message (e.g. a Task sent from the ERP)
  link_document?: string | null
  _status?: 'sending' | 'failed' | 'queued' // local only, for optimistic sends; queued = waiting for the network
  _retryAt?: number // local only: failed, automatic retry scheduled at this time (ms)
  _files?: File[] // local only, attachments of an optimistic send
}
type User = { name: string; full_name: string; user_image?: string; type?: string; enabled?: 0 | 1; custom_status?: string }

const PAGE = 30
const MAX_FILE = 25 * 1024 * 1024
type Uploaded = { file_url: string; file_size: number }
const nameOf = (e: string): string | undefined => Object.fromEntries([...DEFAULT_QUICK, ...getPrefs().quick])[e]
const GROUP_MS = 5 * 60 * 1000

// Dedupe by id and keep oldest → newest.
const merge = (a: Msg[], b: Msg[]) => [...new Map([...a, ...b].map((m) => [m.name, m])).values()].sort((x, y) => x.creation.localeCompare(y.creation))

const json = <T,>(s?: string | null): T | null => {
  try { return s ? JSON.parse(s) : null } catch { return null }
}

// Parent passes key={channel id}, so all state resets when the channel changes.
// In a thread panel, `parent` is the thread's root message and is shown above the replies.
// focusMessage: open around this message (search / deep link) and highlight it.
// pinned: the channel's pinned_messages_string (undefined in threads → no pin actions). onMarkedUnread gets the new unread count.
export default function MessagePane({ channelId, placeholder, users, me, parent, onOpenThread, focusMessage, pinned, onPinsChanged, onMarkedUnread, onOpenUser, onOpenChannel, destinations = [], allowPolls = true, privacyKey, selfChat, onJump }: {
  channelId: string; placeholder: string; users: Record<string, User>; me: User; parent?: Msg; onOpenThread?: (m: Msg) => void; focusMessage?: string
  pinned?: string; onPinsChanged?: () => void; onMarkedUnread?: (count: number) => void
  destinations?: Destination[] // forward targets
  onOpenUser?: (id: string, anchor: DOMRect) => void // profile card
  onOpenChannel?: (id: string) => void // a #channel tag was clicked
  allowPolls?: boolean // off in direct messages: a poll between two people isn't useful
  onJump?: (messageId: string) => void // open this chat at an older message that isn't loaded
  selfChat?: boolean // your chat with yourself: flash messages pop up for you too (to try them)
  privacyKey?: string // chat whose privacy-blur switch applies (a thread uses its channel's); default channelId
}) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [hasOld, setHasOld] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setErrorText] = useState('')
  // No connection isn't an error worth a red bar: the title bar shows Offline and everything resumes when it's back.
  const [noNet, setNoNet] = useState(false) // this chat couldn't load and has nothing saved: say so instead of "very beginning"
  const setError = (msg: string) => { setNoNet(NET_ERR.test(msg ?? '')); setErrorText(NET_ERR.test(msg ?? '') ? '' : msg) }
  const [netTick, setNetTick] = useState(0) // bumped when the network returns, to reload a chat that failed to open
  const [empty, setEmpty] = useState(true)
  const [typers, setTypers] = useState<string[]>([])
  const [replyTo, setReplyTo] = useState<Msg | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Msg | null>(null)
  const input = useRef<RichHandle>(null)
  const [mentionQ, setMentionQ] = useState<string | null>(null) // '@ali' / '#gen' at the caret, or null when not mentioning
  const [mentionIdx, setMentionIdx] = useState(0)
  const [pollOpen, setPollOpen] = useState(false)
  const [emoji, setEmoji] = useState<{ rect: DOMRect; onPick: (e: PickedEmoji) => void; custom?: boolean } | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [viewing, setViewing] = useState<Msg | null>(null)
  const uploaded = useRef(new Map<string, Uploaded[]>()) // temp id → finished uploads, so a retry doesn't re-upload
  const busyOld = useRef(false)
  const latest = useRef<Msg[]>([])
  latest.current = msgs
  const scroller = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const sentinelNew = useRef<HTMLDivElement>(null)
  const [hasNew, setHasNew] = useState(false) // true when opened at an old message
  const busyNew = useRef(false)
  const hasNewRef = useRef(false)
  hasNewRef.current = hasNew
  const [highlight, setHighlight] = useState<string | undefined>(focusMessage)
  const [firstUnread, setFirstUnread] = useState<string | undefined>()
  const [previews, setPreviews] = useState<Record<string, Preview>>({})
  const [forwarding, setForwarding] = useState<Msg | null>(null)
  const [toast, setToast] = useState('')
  const [, prefsChanged] = useState(0) // re-render when Preferences change (quick reactions)
  useEffect(() => {
    const bump = () => prefsChanged((n) => n + 1)
    window.addEventListener('raven:prefs', bump)
    return () => window.removeEventListener('raven:prefs', bump)
  }, [])
  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(''), 3000) }
  const [when, setWhen] = useState<{ anchor: DOMRect; title: string; presets: [string, string][]; onPick: (at: string) => void } | null>(null)
  const [scheduled, setScheduled] = useState<Scheduled[]>([])
  const [blur, setBlur] = useState(() => isBlurred(privacyKey ?? channelId))
  const scrollIdle = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Reading position: "away" = scrolled up from the newest message (a soft shadow over the bottom edge says there's
  // more below, with a ↓ button). Scrolling back down to the end gives a small bounce.
  const [away, setAway] = useState(false)
  const [atEnd, setAtEnd] = useState(0) // bump to replay the bounce
  const awayRef = useRef(false)
  function onMsgsScroll(el: HTMLDivElement) {
    const isAway = el.scrollTop < -40 || hasNew // column-reverse: 0 is the bottom, scrolling up goes negative
    if (isAway === awayRef.current) return
    awayRef.current = isAway
    setAway(isAway)
    if (!isAway) setAtEnd(Date.now())
  }
  useEffect(() => { awayRef.current = hasNew; setAway(hasNew); setAtEnd(0) }, [channelId, hasNew])
  useEffect(() => { // replay the bounce on the list (re-adding the class restarts the CSS animation)
    const el = scroller.current
    if (!atEnd || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.classList.remove('end-bounce'); void el.offsetWidth; el.classList.add('end-bounce')
    const t = setTimeout(() => el.classList.remove('end-bounce'), 1050)
    return () => clearTimeout(t)
  }, [atEnd])
  useEffect(() => {
    const sync = () => setBlur(isBlurred(privacyKey ?? channelId))
    sync()
    window.addEventListener('raven:blur', sync)
    window.addEventListener('raven:prefs', sync)
    return () => { window.removeEventListener('raven:blur', sync); window.removeEventListener('raven:prefs', sync) }
  }, [channelId, privacyKey])
  const [showScheduled, setShowScheduled] = useState(false)
  const [seen, setSeen] = useState<{ m: Msg; anchor: DOMRect } | null>(null)
  const [progress, setProgress] = useState<Record<string, number>>({}) // "<temp id>#<file index>" → 0..1
  const uploadProgress = (m: Msg) => {
    const fs = m._files ?? []
    const total = fs.reduce((n, f) => n + f.size, 0)
    return total ? fs.reduce((n, f, i) => n + f.size * (progress[`${m.name}#${i}`] ?? 0), 0) / total : 0
  }
  const loadScheduled = () => api<Scheduled[]>('raven.api.scheduled_message.get_scheduled_messages', { channel_id: channelId }).then(setScheduled).catch(() => {})
  useEffect(() => {
    loadScheduled()
    window.addEventListener('raven:scheduled', loadScheduled) // the backup sender in Workspace delivered one
    return () => window.removeEventListener('raven:scheduled', loadScheduled)
  }, [])
  // The server's "updated" socket event doesn't always reach us: while something is pending, re-check every 30 s
  // so a sent or failed message updates on screen without reopening the chat.
  useEffect(() => {
    if (!scheduled.some((x) => x.status === 'Scheduled')) return
    const t = setInterval(loadScheduled, 30e3)
    return () => clearInterval(t)
  }, [scheduled])
  const addPreviews = (p?: Record<string, Preview>) => { if (p && Object.keys(p).length) setPreviews((cur) => ({ ...cur, ...p })) }
  // Previews for messages that arrived live (or got fetched later by the server's background job).
  const fetchPreviews = (ms: Msg[]) => {
    const urls = [...new Set(ms.flatMap((m) => (m.links ?? '').split('\n').map((u) => u.trim()).filter(Boolean)))]
    if (urls.length) api('raven.api.preview_links.get_previews', { urls: urls.slice(0, 50) }, 'POST').then(addPreviews).catch(() => {})
  } // "New" divider goes above this message
  const markedUnread = useRef(false) // after "Mark unread", stop marking the channel read while it stays open
  const pinnedIds = new Set((pinned ?? '').split('\n').filter(Boolean))
  const markRead = () => { if (!markedUnread.current) api('raven.api.raven_channel_member.track_visit', { channel_id: channelId }, 'POST').catch(() => {}) }

  useEffect(() => {
    // Like Raven v3: open at the first unread (server returns first_unread_message) and mark read ourselves
    // via track_visit, instead of the deprecated update_last_visit write inside the read.
    api('raven.api.chat_stream.get_messages', { channel_id: channelId, limit: PAGE, base_message: focusMessage, update_last_visit: false, anchor_to_unread: !focusMessage })
      .then((r) => {
        setMsgs((cur) => merge(cur.filter((m) => m._status), r.messages ?? [])) // keep unsent ones on a reload after reconnecting
        setHasOld(!!r.has_old_messages)
        setHasNew(!!r.has_new_messages)
        setFirstUnread(r.first_unread_message)
        setNoNet(false)
        addPreviews(r.previews)
        markRead()
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [channelId, netTick])

  // Scroll the searched message (or the first unread) into view once rendered, then fade the highlight.
  useEffect(() => {
    const target = focusMessage ?? firstUnread
    if (loading || !target) return
    document.getElementById(`msg-${target}`)?.scrollIntoView({ block: focusMessage ? 'center' : 'start' })
    const t = setTimeout(() => setHighlight(undefined), 3000)
    return () => clearTimeout(t)
  }, [loading])

  async function loadNewer() {
    const newest = [...msgs].reverse().find((m) => !m._status)
    if (busyNew.current || !newest) return
    busyNew.current = true
    try {
      const r = await api('raven.api.chat_stream.get_newer_messages', { channel_id: channelId, from_message: newest.name, limit: PAGE })
      setMsgs((m) => merge(m, r.messages ?? []))
      setHasNew(!!r.has_new_messages)
      addPreviews(r.previews)
    } catch (e: any) {
      setError(e.message)
    } finally {
      busyNew.current = false
    }
  }

  useEffect(() => {
    if (!hasNew || !sentinelNew.current) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadNewer(), { root: scroller.current, rootMargin: '400px' })
    io.observe(sentinelNew.current)
    return () => io.disconnect()
  }, [hasNew, msgs])

  // Realtime updates for this channel.
  useEffect(
    () =>
      window.raven.on((event, d) => {
        if (event === 'raven_channel_typers' && d?.channel === channelId) return setTypers((d.users ?? []).filter((u: string) => u !== me.name))
        if (event === 'socket:connect' && d?.reconnect) return void fillGap()
        if (event === 'raven_scheduled_message_updated') return void loadScheduled()
        if (event === 'upload:progress') return setProgress((p) => ({ ...p, [d.id]: d.fraction }))
        if (d?.channel_id !== channelId) return
        const id = d.message_id
        if (event === 'message_created' && d.message_details) {
          if (hasNewRef.current) return // viewing history: it arrives when scrolling down via get_newer_messages
          const m: Msg = d.message_details
          // Drop our optimistic copy: its id is the client_id the server stores as message_batch_id.
          setMsgs((all) => merge(all.filter((x) => x.name !== m.message_batch_id), [m]))
          playCheat(m.name, htmlToText(m.text ?? '')) // live messages only, never history
          if (m.owner !== me.name || selfChat) playFlash(m.name, htmlToText(m.text ?? ''))
          fetchPreviews([m])
          markRead()
        } else if (event === 'message_edited') setMsgs((all) => all.map((x) => (x.name === id ? { ...x, ...d.message_details } : x)))
        else if (event === 'message_deleted') setMsgs((all) => all.filter((x) => x.name !== id))
        else if (event === 'link_previews_updated') fetchPreviews(latest.current)
        else if (event === 'message_reacted') setMsgs((all) => all.map((x) => (x.name === id ? { ...x, message_reactions: d.reactions } : x)))
      }),
    [channelId]
  )

  // After a reconnect, fetch whatever arrived while we were offline.
  async function fillGap() {
    const newest = [...latest.current].reverse().find((m) => !m._status)
    if (!newest) return
    try {
      const r = await api('raven.api.chat_stream.get_newer_messages', { channel_id: channelId, from_message: newest.name, limit: 100 })
      setMsgs((m) => merge(m, r.messages ?? []))
      addPreviews(r.previews)
    } catch {}
  }

  async function loadOlder() {
    if (busyOld.current || !msgs.length) return
    busyOld.current = true
    try {
      const r = await api('raven.api.chat_stream.get_older_messages', { channel_id: channelId, from_message: msgs[0].name, limit: PAGE })
      setMsgs((m) => merge(r.messages ?? [], m))
      addPreviews(r.previews)
      setHasOld(!!r.has_old_messages)
    } catch (e: any) {
      setError(e.message)
    } finally {
      busyOld.current = false
    }
  }

  // Sentinel sits at the visual top of a column-reverse list; seeing it loads older messages.
  useEffect(() => {
    if (!hasOld || !sentinel.current) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadOlder(), { root: scroller.current, rootMargin: '400px' })
    io.observe(sentinel.current)
    return () => io.disconnect()
  }, [hasOld, msgs])

  // Failed sends retry automatically with exponential backoff (2s, 4s, 8s … capped at 60s, 8 tries), and at once
  // when the network comes back. Safe to repeat: the temp id is the server's client_id, so a message never doubles.
  const retries = useRef(new Map<string, { n: number; timer?: ReturnType<typeof setTimeout> }>())
  const msgsRef = useRef(msgs)
  msgsRef.current = msgs
  const RETRY_MAX = 8
  function retryNow(m: Msg) {
    clearTimeout(retries.current.get(m.name)?.timer)
    retries.current.set(m.name, { n: 0 })
    deliver(m)
  }
  useEffect(() => {
    const retryAll = () => msgsRef.current.filter((m) => m._status === 'failed' || m._status === 'queued').forEach(retryNow)
    const back = () => { retryAll(); if (!msgsRef.current.some((m) => !m._status)) setNetTick((n) => n + 1) }
    window.addEventListener('online', back)
    const off = window.raven.on((event) => { if (event === 'socket:connect') retryAll() })
    return () => {
      window.removeEventListener('online', back)
      off()
      retries.current.forEach((r) => clearTimeout(r.timer))
      // Leaving the chat with unsent text: put it back in the draft so nothing typed is lost.
      const unsent = msgsRef.current.filter((m) => (m._status === 'failed' || m._status === 'queued') && m.text && !m._files?.length).map((m) => m.text).join('')
      if (unsent) saveDraft(channelId, (getDrafts()[channelId] ?? '') + unsent)
    }
  }, [])

  const joinThread = useRef<Promise<unknown> | null>(null)
  async function deliver(m: Msg) {
    if (!navigator.onLine) return void setMsgs((all) => all.map((x) => (x.name === m.name ? { ...x, _status: 'queued', _retryAt: undefined } : x)))
    setMsgs((all) => all.map((x) => (x.name === m.name ? { ...x, _status: 'sending', _retryAt: undefined } : x)))
    try {
      // Someone else's thread: the server refuses messages from non-members ("Join this thread…"), so join it first, once.
      if (parent) await (joinThread.current ??= api<Record<string, unknown>>('raven.api.raven_channel_member.get_channel_members', { channel_id: channelId })
        .then((ms) => ms?.[me.name] ? null : api('frappe.client.insert', { doc: { doctype: 'Raven Channel Member', channel_id: channelId, user_id: me.name } }, 'POST'))
        .catch((e) => { joinThread.current = null; throw e }))
      let done = uploaded.current.get(m.name)
      if (!done) {
        done = await Promise.all((m._files ?? []).map(async (f) => {
          const r = await window.raven.upload(f, undefined, `${m.name}#${(m._files ?? []).indexOf(f)}`)
          if (r.error) throw new Error(r.error)
          return r.data as Uploaded
        }))
        uploaded.current.set(m.name, done)
      }
      // Temp id doubles as client_id: a retry with the same id never duplicates.
      const r = await api<Msg[]>('raven.api.raven_message.send_message_with_attachments',
        { channel_id: channelId, content: m.text, files: done, client_id: m.name, is_reply: m.is_reply ? 1 : 0, linked_message: m.linked_message ?? null, send_silently: false }, 'POST')
      uploaded.current.delete(m.name)
      retries.current.delete(m.name)
      if (Array.isArray(r) && r[0]) playCheat(r[0].name, htmlToText(m.text ?? '')) // the sender sees their cheat too
      if (selfChat && Array.isArray(r) && r[0]) playFlash(r[0].name, htmlToText(m.text ?? ''))
      setMsgs((all) => merge(all.filter((x) => x.name !== m.name), Array.isArray(r) ? r : []))
    } catch (e: any) {
      if (!navigator.onLine || NET_ERR.test(e.message ?? '')) {
        // Network trouble: wait quietly (no retry limit); the 'online' event or this timer sends it.
        retries.current.set(m.name, { n: 0, timer: setTimeout(() => deliver(m), 15000) })
        return void setMsgs((all) => all.map((x) => (x.name === m.name ? { ...x, _status: 'queued', _retryAt: undefined } : x)))
      }
      const n = (retries.current.get(m.name)?.n ?? 0) + 1
      const auto = n <= RETRY_MAX && !/AUTH|permission|not allowed|too large/i.test(e.message ?? '')
      const delay = Math.min(60, 2 ** n) * 1000
      retries.current.set(m.name, { n, timer: auto ? setTimeout(() => deliver(m), delay) : undefined })
      if (!auto) setError(e.message)
      setMsgs((all) => all.map((x) => (x.name === m.name ? { ...x, _status: 'failed', _retryAt: auto ? Date.now() + delay : undefined } : x)))
    }
  }

  // Opening a chat (sidebar, search, shortcuts) puts the cursor in its message box. The pane remounts per chat.
  useEffect(() => { const t = setTimeout(() => input.current?.focus(), 0); return () => clearTimeout(t) }, [])

  function addFiles(list: FileList | File[] | null) {
    const arr = [...(list ?? [])]
    const big = arr.filter((f) => f.size > MAX_FILE)
    if (big.length) setError(`Too large (max 25 MB): ${big.map((f) => f.name).join(', ')}`)
    setFiles((cur) => [...cur, ...arr.filter((f) => f.size <= MAX_FILE)])
    input.current?.focus() // back to typing; otherwise Enter would "click" the ＋ button and reopen the file picker
  }

  function sendVoice(f: File) {
    const m: Msg = { name: crypto.randomUUID(), owner: me.name, creation: nowServer(), message_type: 'Text', text: '', _files: [f], _status: 'sending' }
    setMsgs((all) => [...all, m])
    scroller.current?.scrollTo({ top: 0 })
    deliver(m)
  }

  function send() {
    const html = input.current!.empty() ? '' : input.current!.html()
    if (!html && !files.length) return
    // shortcut: sending while viewing history leaves a gap until the channel is reopened; upgrade by reloading the latest page here.
    const m: Msg = { name: crypto.randomUUID(), owner: me.name, creation: nowServer(), message_type: 'Text',
      text: html, _files: files.length ? files : undefined, _status: 'sending' }
    if (replyTo) Object.assign(m, { is_reply: 1, linked_message: replyTo.name, replied_message_details: JSON.stringify({ owner: replyTo.owner, text: replyTo.text }) })
    setMsgs((all) => [...all, m])
    input.current!.clear()
    setMentionQ(null)
    setFiles([])
    setReplyTo(null)
    setError('')
    window.raven.typingStopped(channelId)
    scroller.current?.scrollTo({ top: 0 }) // top:0 is the bottom in column-reverse
    deliver(m)
  }

  async function schedule(at: string) {
    const html = input.current!.html()
    try {
      // Not create_scheduled_message: a custom Server Script on erp.sarmaaya.pk validates `channel` and `message`,
      // which that method can't pass. insert sends them alongside Raven's own channel_id / text (verified 2026-12-08).
      const doc = await api<{ scheduled_time: string }>('frappe.client.insert', {
        doc: { doctype: 'Raven Scheduled Message', channel_id: channelId, text: html, scheduled_time: at, channel: channelId, message: html }
      }, 'POST')
      input.current!.clear()
      setReplyTo(null)
      flash(`🕒 Scheduled for ${fmtWhen(doc?.scheduled_time ?? at)}`) // server rounds up to the next 5 minutes
      loadScheduled()
    } catch { flash('🕒 Not scheduled yet – your text is still in the box') } // nothing was saved, so say so (no error text)
  }
  // Scheduled-message actions never show server errors (the site's script throws noisy ones); the list just refreshes.
  async function schedAction(s: Scheduled, call: Promise<unknown>) {
    await call.catch(() => {})
    loadScheduled()
  }
  // Reschedule (also retries a Failed one); the server script needs its channel/message aliases on every save.
  const reschedule = (s: Scheduled, at: string) => schedAction(s, api('frappe.client.set_value', {
    doctype: 'Raven Scheduled Message', name: s.name, fieldname: { scheduled_time: at, status: 'Scheduled', channel: s.channel_id, message: s.text }
  }, 'POST'))

  const mq = mentionQ?.slice(1).toLowerCase() ?? ''
  const people = !mentionQ?.startsWith('@') ? [] : Object.values(users)
    .filter((u) => u.type !== 'Bot' && u.enabled !== 0 && u.name !== me.name &&
      (u.full_name?.toLowerCase().includes(mq) || u.name.toLowerCase().startsWith(mq)))
    .sort((a, b) => +!a.full_name.toLowerCase().startsWith(mq) - +!b.full_name.toLowerCase().startsWith(mq) || a.full_name.localeCompare(b.full_name))
    .slice(0, 8)
  const chans = !mentionQ?.startsWith('#') ? [] : destinations
    .filter((d) => d.type === 'Channel' && d.label.toLowerCase().includes(mq))
    .sort((a, b) => +!a.label.toLowerCase().startsWith(mq) - +!b.label.toLowerCase().startsWith(mq) || a.label.localeCompare(b.label))
    .slice(0, 8)
  const emojis = mentionQ?.startsWith(':') ? searchEmoji(mq) : []
  const cheats = mentionQ?.startsWith('!!') ? CHEATS.filter(([c]) => c.startsWith(mentionQ.slice(2).toLowerCase())) : []
  const suggestions = people.length || chans.length || emojis.length || cheats.length

  function onDraft(isEmpty: boolean) {
    setEmpty(isEmpty)
    saveDraft(channelId, isEmpty || !input.current ? '' : input.current.html())
    if (!isEmpty) window.raven.typing(channelId)
  }

  function pickMention(i: number) {
    const c = chans[i]
    if (cheats[i]) input.current!.mention(cheats[i][0], `!!${cheats[i][0]} `, 'text')
    else if (emojis[i]) input.current!.mention(emojis[i].id, emojis[i].native, 'emoji')
    else if (c) input.current!.mention(c.id, c.label, 'channel')
    else if (people[i]) input.current!.mention(people[i].name, people[i].full_name)
    setMentionQ(null)
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    // ↑ in an empty composer edits your last message, like Slack.
    if (e.key === 'ArrowUp' && empty && mentionQ === null && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
      const last = [...msgs].reverse().find((m) => m.owner === me.name && m.message_type === 'Text' && !m._status)
      if (last) { e.preventDefault(); setEditing(last.name); document.getElementById(`msg-${last.name}`)?.scrollIntoView({ block: 'nearest' }) }
      return
    }
    if (mentionQ !== null && suggestions) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setMentionIdx((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + suggestions) % suggestions)
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.nativeEvent.isComposing) {
        e.preventDefault()
        return pickMention(mentionIdx < suggestions ? mentionIdx : 0)
      }
      if (e.key === 'Escape') { e.preventDefault(); return setMentionQ(null) }
    }
  }

  const name = (id: string) => users[id]?.full_name ?? id
  const report = (e: Error) => setError(e.message)

  // Toggles: adds if absent, removes if present. The socket's message_reacted updates the UI.
  // Custom emoji react with their image URL as the reaction and is_custom.
  // Shown at once (slow internet shouldn't make a reaction feel stuck); undone if the server refuses it.
  const react = (m: Msg, emoji: string, emojiName?: string, isCustom = false) => {
    const label = emojiName ?? nameOf(emoji) ?? emoji
    const flip = () => setMsgs((all) => all.map((x) => (x.name === m.name ? { ...x, message_reactions: toggleReaction(x.message_reactions, emoji, me.name, label, isCustom) } : x)))
    flip()
    api('raven.api.reactions.react', { message_id: m.name, reaction: emoji, is_custom: isCustom, emoji_name: label }, 'POST').catch((e) => { flip(); report(e) })
  }

  // Insert an emoji at the composer caret.
  const insertEmoji = (e: PickedEmoji) => e.native && input.current?.insertText(e.native)

  async function saveEdit(m: Msg, html: string) {
    setEditing(null)
    if (!html || html === m.text) return
    setMsgs((all) => all.map((x) => (x.name === m.name ? { ...x, text: html, is_edited: 1 } : x)))
    await api('frappe.client.set_value', { doctype: 'Raven Message', name: m.name, fieldname: { text: html } }, 'POST').catch(report)
  }

  async function confirmDelete() {
    const m = deleting!
    setDeleting(null)
    try {
      await api('raven.api.raven_message.delete_messages', { message_ids: [m.name] }, 'POST')
      setMsgs((all) => all.filter((x) => x.name !== m.name))
    } catch (e: any) { report(e) }
  }

  // Click a reply's quote: glide up through the history (the top sentinel loads older pages as we pass it) until
  // the original is on screen, then centre and highlight it. Very old (>12 pages up): reopen the chat at it (onJump).
  async function jumpTo(id: string) {
    const box = scroller.current
    for (let i = 0; i < 12 && box && !document.getElementById(`msg-${id}`) && box.querySelector('.msgs-more'); i++) {
      box.scrollTo({ top: -box.scrollHeight, behavior: 'smooth' }) // column-reverse: the top is negative
      await new Promise((r) => setTimeout(r, 650))
    }
    const el = document.getElementById(`msg-${id}`)
    if (!el) return onJump?.(id)
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setHighlight(id)
    setTimeout(() => setHighlight((h) => (h === id ? undefined : h)), 2500)
  }
  const actions = (m: Msg): Actions => ({
    jump: m.linked_message ? () => jumpTo(m.linked_message!) : undefined,
    react: (emoji, emojiName, isCustom) => react(m, emoji, emojiName, isCustom),
    pickReaction: (rect) => setEmoji({ rect, custom: true, onPick: (e) => (e.src ? react(m, e.src, e.id, true) : react(m, e.native!, e.id)) }),
    reply: () => { setReplyTo(m); input.current?.focus() },
    thread: onOpenThread && !m._status ? () => onOpenThread(m) : undefined,
    edit: () => setEditing(m.name),
    del: () => setDeleting(m),
    copy: () => navigator.clipboard.writeText(htmlToText(m.text ?? '')),
    note: () => {
      const who = name(m.is_bot_message && m.bot ? m.bot : m.owner)
      addNote({ html: m.text ? sanitize(m.text) : `<p>${m.file ? fileName(m.file) : 'Message'}</p>`, from: `${who} · ${placeholder}`, title: '' })
      flash('📝 Added to Notes')
    },
    markUnread: onMarkedUnread && !m._status ? async () => {
      try {
        const n = await api<number>('raven.api.raven_channel_member.mark_channel_as_unread', { channel_id: channelId, message_id: m.name }, 'POST')
        markedUnread.current = true
        setFirstUnread(m.name)
        onMarkedUnread(typeof n === 'number' ? n : 1)
      } catch (e: any) { report(e) }
    } : undefined,
    forward: !m._status && m.message_type !== 'Poll' ? () => setForwarding(m) : undefined,
    seen: m.owner === me.name && !m._status && !m.is_bot_message ? (anchor) => setSeen({ m, anchor }) : undefined,
    remind: !m._status ? (anchor) => setWhen({ anchor, title: 'Remind me about this', presets: REMIND_PRESETS(),
      onPick: (at) => api('raven.api.reminders.create_reminder', { message_id: m.name, remind_at: at }, 'POST').then(() => { flash(`⏰ I'll remind you ${fmtWhen(at)}`); window.dispatchEvent(new Event('raven:reminders')) }).catch(report) }) : undefined,
    hidePreview: m.owner === me.name ? () => {
      setMsgs((all) => all.map((x) => (x.name === m.name ? { ...x, hide_link_preview: 1 } : x)))
      api('raven.api.preview_links.hide_link_preview', { message_id: m.name }, 'POST').catch(report)
    } : undefined,
    previews,
    pin: pinned !== undefined && !m._status ? () =>
      api('raven.api.raven_channel.toggle_pin_message', { channel_id: channelId, message_id: m.name }, 'POST').then(onPinsChanged).catch(report) : undefined,
    pinned: pinnedIds.has(m.name),
    save: () => {
      const by = json<string[]>(m._liked_by) ?? []
      const saved = by.includes(me.name)
      const next = JSON.stringify(saved ? by.filter((u) => u !== me.name) : [...by, me.name])
      setMsgs((all) => all.map((x) => (x.name === m.name ? { ...x, _liked_by: next } : x)))
      api('raven.api.raven_message.save_message', { message_id: m.name, add: saved ? 'No' : 'Yes' }, 'POST').catch(report)
    },
    saveEdit: (text) => saveEdit(m, text),
    cancelEdit: () => setEditing(null)
  })

  return (
    <div className="pane"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files) }}>
      {dragging && <div className="drop-overlay">Drop files to upload to {placeholder}</div>}
      <div className={`msgs ${blur ? 'blur-on' : ''} ${blur && getPrefs().blurNames ? 'blur-names' : ''}`} ref={scroller} onScroll={(e) => {
        const el = e.currentTarget
        onMsgsScroll(el)
        if (!blur) return
        el.classList.add('scrolling') // keep everything blurred while scrolling; hover only reveals once you stop
        clearTimeout(scrollIdle.current)
        scrollIdle.current = setTimeout(() => el.classList.remove('scrolling'), 250)
      }}>
        {/* Column-reverse list: first child is the bottom. Scheduled messages sit under the newest message, soonest first. */}
        {!hasNew && [...scheduled].sort((a, b) => b.scheduled_time.localeCompare(a.scheduled_time)).map((s) => (
          <div key={s.name} className="sched-msg">
            <div className="sched-msg-head">
              {/* No server errors here: the app's backup sender delivers these itself (see Workspace). */}
              <b>🕒 {+parseServer(s.scheduled_time) <= Date.now() ? 'Sending…' : `Scheduled · sends ${friendlyWhen(s.scheduled_time)}`}</b>
              <span className="sched-msg-actions">
                <button className="rem-btn primary" onClick={() => schedAction(s, sendScheduledNow(s))}>Send now</button>
                <button className="rem-btn" onClick={(e) => setWhen({ anchor: e.currentTarget.getBoundingClientRect(), title: 'Change send time', presets: schedulePresets(), onPick: (at) => reschedule(s, at) })}>
                  Change time</button>
                <button className="rem-btn danger" onClick={() => schedAction(s, api('frappe.client.delete', { doctype: 'Raven Scheduled Message', name: s.name }, 'POST'))}>Delete</button>
              </span>
            </div>
            <div className="msg-text" dangerouslySetInnerHTML={{ __html: sanitize(s.text) }} />
          </div>
        ))}
        {hasNew && <div ref={sentinelNew} className="msgs-more muted">Loading newer messages…</div>}
        {/* A flash-only message (#HELP#ME[…]) isn't shown to receivers: it popped up on their screen instead. */}
        {[...msgs].filter((m) => m.owner === me.name || !(m.message_type === 'Text' && m.text && flashOnly(m.text))).reverse().map((m, i, rev) => {
          const prev = rev[i + 1]
          const d = parseServer(m.creation)
          const pd = prev && parseServer(prev.creation)
          const newDay = !pd || pd.toDateString() !== d.toDateString()
          const grouped = !newDay && prev.owner === m.owner && prev.message_type !== 'System' && +d - +pd < GROUP_MS && !m.is_reply
          return (
            <div key={m.name} id={`msg-${m.name}`} className={highlight === m.name ? 'msg-highlight' : undefined}>
              {newDay && <div className="day"><span>{fmtDay(d)}</span></div>}
              {m.name === firstUnread && <div className="new-divider" role="separator"><span>New</span></div>}
              <Message m={m} grouped={grouped} time={d} name={name} users={users} me={me.name} onRetry={() => retryNow(m)}
                editing={editing === m.name} actions={actions(m)} onOpenImage={() => setViewing(m)} onUser={onOpenUser} onChannel={onOpenChannel}
                progress={m._status === 'sending' && m._files?.length ? uploadProgress(m) : undefined} />
            </div>
          )
        })}
        {hasOld && <div ref={sentinel} className="msgs-more muted">Loading older messages…</div>}
        {loading && <div className="msgs-more muted">Loading…</div>}
        {!loading && !hasOld && !error && (parent ? (
          <div className="thread-root">
            <Message m={parent} grouped={false} time={parseServer(parent.creation)} name={name} users={users} me={me.name}
              onRetry={() => {}} editing={false} actions={{ ...actions(parent), edit: undefined, del: undefined }} onOpenImage={() => setViewing(parent)} />
            <div className="thread-count muted">{msgs.length} {msgs.length === 1 ? 'reply' : 'replies'}</div>
          </div>
        ) : <div className="msgs-start muted">{noNet ? 'No internet. Messages will load when you’re back online.' : `This is the very beginning of ${placeholder}.`}</div>)}
        <ErrorNote text={error} />
      </div>
      <div className={`msgs-edge ${away ? 'away' : ''}`}>
        {away && !hasNew && <button className="msgs-down" onClick={() => scroller.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          title="Jump to newest" aria-label="Jump to newest message">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v9M3.5 7.5 8 12l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>}
      </div>
      {people.length > 0 && (
        <div className="mention-picker" role="listbox" aria-label="People">
          <div className="mention-title muted">People</div>
          {people.map((u, i) => (
            <button key={u.name} role="option" aria-selected={i === mentionIdx} className={i === mentionIdx ? 'on' : ''}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setMentionIdx(i)} onClick={() => pickMention(i)}>
              <Avatar name={u.full_name} image={u.user_image} size={22} />
              <b>{u.full_name}</b><span className="muted">{u.name}</span>
            </button>
          ))}
        </div>
      )}
      {chans.length > 0 && (
        <div className="mention-picker" role="listbox" aria-label="Channels">
          <div className="mention-title muted">Channels</div>
          {chans.map((c, i) => (
            <button key={c.id} role="option" aria-selected={i === mentionIdx} className={i === mentionIdx ? 'on' : ''}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setMentionIdx(i)} onClick={() => pickMention(i)}>
              <span className="mention-chan-icon">{c.icon ?? '#'}</span><b>{c.label}</b>
            </button>
          ))}
        </div>
      )}
      {cheats.length > 0 && (
        <div className="mention-picker" role="listbox" aria-label="Effects">
          <div className="mention-title muted">✨ Effects · everyone in this chat sees it</div>
          {cheats.map(([c, what], i) => (
            <button key={c} role="option" aria-selected={i === mentionIdx} className={i === mentionIdx ? 'on' : ''}
              ref={i === mentionIdx ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined} // long list: keep the arrow-key pick in view
              onMouseDown={(ev) => ev.preventDefault()} onMouseEnter={() => setMentionIdx(i)} onClick={() => pickMention(i)}>
              <b>!!{c}</b><span className="muted">{what}</span>
            </button>
          ))}
        </div>
      )}
      {emojis.length > 0 && (
        <div className="mention-picker" role="listbox" aria-label="Emoji">
          <div className="mention-title muted">{mq ? <>Emoji matching “:{mq}”</> : <>Popular emoji · keep typing to search</>}</div>
          {emojis.map((e, i) => (
            <button key={e.id} role="option" aria-selected={i === mentionIdx} className={i === mentionIdx ? 'on' : ''}
              onMouseDown={(ev) => ev.preventDefault()} onMouseEnter={() => setMentionIdx(i)} onClick={() => pickMention(i)}>
              <span className="mention-emoji">{e.native}</span><b>:{e.id}:</b>
            </button>
          ))}
        </div>
      )}
      {scheduled.length > 0 && (
        <button className="sched-banner" onClick={() => setShowScheduled(true)}>
          🕒 {scheduled.length} scheduled {scheduled.length === 1 ? 'message' : 'messages'} · <u>See all</u>
        </button>
      )}
      {replyTo && (
        <div className="replying">
          <span>Replying to <b>{name(replyTo.owner)}</b>: {stripTags(replyTo.text ?? '').slice(0, 120) || replyTo.message_type}</span>
          <button onClick={() => setReplyTo(null)} aria-label="Cancel reply">✕</button>
        </div>
      )}
      <div className={`composer ${replyTo ? 'with-reply' : ''}`}>
        {files.length > 0 && (
          <div className="attachments">
            {files.map((f, i) => <FileChip key={i} file={f} onRemove={() => setFiles((cur) => cur.filter((_, j) => j !== i))} />)}
          </div>
        )}
        <div className="format-bar" role="toolbar" aria-label="Formatting">
          {FORMAT_BUTTONS.map(([kind, label, title]) => (
            <button key={kind} title={title} aria-label={title} className={`fmt-${kind}`}
              onMouseDown={(e) => e.preventDefault()} onClick={() => input.current?.format(kind)}>{label}</button>
          ))}
        </div>
        <div className="composer-row">
        <button className="attach" onClick={() => picker.current?.click()} aria-label="Attach files" title="Attach files">＋</button>
        {allowPolls && <button className="attach" onClick={() => setPollOpen(true)} aria-label="Create poll" title="Create poll">📊</button>}
        <input ref={picker} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
        <RichInput ref={input} label="Message" initialHtml={getDrafts()[channelId] ?? ''} placeholder={`Message ${placeholder}`} onChange={onDraft} onEnter={send} onKeyDown={onKey}
          onFiles={addFiles} onMentionQuery={(q) => { setMentionQ(q); setMentionIdx(0) }} />
        <button className="attach" title="Emoji" aria-label="Insert emoji"
          onClick={(e) => setEmoji({ rect: e.currentTarget.getBoundingClientRect(), onPick: insertEmoji })}>☺︎</button>
        <VoiceButton onSend={sendVoice} onError={setError} />
        <button className="send" onClick={send} disabled={empty && !files.length} aria-label="Send">➤</button>
        <button className="attach schedule" disabled={empty || files.length > 0} title={files.length ? 'Files can’t be scheduled' : 'Schedule for later'} aria-label="Schedule message"
          onClick={(e) => setWhen({ anchor: e.currentTarget.getBoundingClientRect(), title: 'Schedule message', presets: schedulePresets(), onPick: schedule })}>🕒</button>
        </div>
      </div>
      <div className="typing muted" aria-live="polite">{typingText(typers.map(name))}</div>
      {deleting && (
        <div className="modal-bg" onClick={() => setDeleting(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="del-title" onClick={(e) => e.stopPropagation()}>
            <h3 id="del-title">Delete message</h3>
            <p>Are you sure you want to delete this message? This cannot be undone.</p>
            <div className="msg-preview">{stripTags(deleting.text ?? '').slice(0, 300) || deleting.message_type}</div>
            <div className="modal-actions">
              <button className="btn-plain" autoFocus onClick={() => setDeleting(null)}>Cancel</button>
              <button className="btn-danger" onClick={confirmDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
      {forwarding && (
        <ForwardDialog messageId={forwarding.name} destinations={destinations.filter((d) => d.id !== channelId)}
          preview={stripTags(forwarding.text ?? '').slice(0, 200) || (forwarding.file ? `📄 ${decodeURIComponent(forwarding.file.split('/').pop() ?? '')}` : '')}
          onClose={() => setForwarding(null)}
          onDone={(n) => { setForwarding(null); flash(`Forwarded to ${n} ${n === 1 ? 'conversation' : 'conversations'}`) }} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
      {when && <WhenMenu {...when} onClose={() => setWhen(null)} />}
      {seen && <SeenBy messageId={seen.m.name} anchor={seen.anchor} name={name} users={users} onClose={() => setSeen(null)} />}
      {showScheduled && <ScheduledDialog rows={scheduled} onChanged={loadScheduled} onClose={() => setShowScheduled(false)} />}
      {emoji && <EmojiPicker anchor={emoji.rect} onPick={emoji.onPick} custom={emoji.custom} onClose={() => setEmoji(null)} />}
      {pollOpen && <CreatePoll channelId={channelId} onClose={() => setPollOpen(false)} />}
      {viewing?.file && <Lightbox file={viewing.file} onClose={() => setViewing(null)} />}
    </div>
  )
}

// Full-size image: copy it, download it, or drag a box over text to copy that text (OCR in the main process).
function Lightbox({ file, onClose }: { file: string; onClose: () => void }) {
  const url = fileUrl(file) ?? ''
  const img = useRef<HTMLImageElement>(null)
  const [picking, setPicking] = useState(false)
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [note, setNote] = useState('')
  const flash = (t: string) => { setNote(t); setTimeout(() => setNote((n) => (n === t ? '' : n)), 4000) }
  // Zoom (wheel / pinch, double-click, − 100% + buttons) and drag to move around when zoomed in.
  const [view, setView] = useState({ z: 1, x: 0, y: 0 })
  const pan = useRef<{ sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null)
  const panned = useRef(false) // a drag just ended: the click that follows must not close the viewer
  const zoom = (z: number) => setView((v) => { const n = Math.min(8, Math.max(1, z)); return n === 1 ? { z: 1, x: 0, y: 0 } : { ...v, z: n } })
  // Box positions are in the image's unzoomed size, so the OCR box follows the zoom.
  const pos = (e: React.MouseEvent) => { const r = img.current!.getBoundingClientRect(), z = view.z; return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)) / z, y: Math.max(0, Math.min(r.height, e.clientY - r.top)) / z } }
  async function read(b: NonNullable<typeof box>) {
    const el = img.current!, k = (el.naturalWidth * view.z) / el.getBoundingClientRect().width
    const [x, y, w, h] = [Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0)]
    const rect = w > 6 && h > 6 ? { x: Math.round(x * k), y: Math.round(y * k), width: Math.round(w * k), height: Math.round(h * k) } : undefined // a click reads the whole image
    setNote('Reading text…'); setPicking(false) // stop the drag while it reads
    const r = await window.raven.ocrImage(url, rect)
    setBox(null)
    flash(r.error ? 'Couldn’t read the text. Try again.' : r.data ? `✓ Text copied: “${r.data.length > 60 ? r.data.slice(0, 60) + '…' : r.data}”` : 'No text found there')
  }
  return (
    <div className="modal-bg lightbox" onClick={() => { if (!picking && !panned.current) onClose(); panned.current = false }}
      onWheel={(e) => zoom(view.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)))}
      onMouseMove={picking && box ? (e) => { const p = pos(e); setBox({ ...box, x1: p.x, y1: p.y }) }
        : pan.current ? (e) => { const p = pan.current!; p.moved = true; setView((v) => ({ ...v, x: p.x + e.clientX - p.sx, y: p.y + e.clientY - p.sy })) } : undefined}
      onMouseUp={picking && box ? () => read(box) : () => { if (pan.current?.moved) panned.current = true; pan.current = null }}
      onKeyDown={(e) => e.key === 'Escape' ? (picking ? (setPicking(false), setBox(null)) : onClose()) : e.key === '+' || e.key === '=' ? zoom(view.z * 1.25) : e.key === '-' ? zoom(view.z / 1.25) : e.key === '0' && zoom(1)}>
      <div className={`lightbox-img ${picking ? 'picking' : view.z > 1 ? 'zoomed' : ''}`} onClick={(e) => e.stopPropagation()}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}
        onDoubleClick={picking ? undefined : () => zoom(view.z > 1 ? 1 : 2.5)}
        onMouseDown={picking ? (e) => { e.preventDefault(); const p = pos(e); setBox({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }) }
          : view.z > 1 ? (e) => { e.preventDefault(); pan.current = { sx: e.clientX, sy: e.clientY, x: view.x, y: view.y, moved: false } } : undefined}>
        <img ref={img} src={url} alt="" draggable={false} />
        {box && <div className="ocr-box" style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />}
      </div>
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        {note || picking ? <span role="status">{note || 'Drag a box over the text to copy it (or click for all text)'}</span> : <span>{fileName(file)}</span>}
        <span className="zoom-btns">
          <button className="btn-plain" onClick={() => zoom(view.z / 1.25)} disabled={view.z <= 1} aria-label="Zoom out" title="Zoom out (−)">−</button>
          <button className="btn-plain" onClick={() => zoom(1)} title="Actual fit (0)">{Math.round(view.z * 100)}%</button>
          <button className="btn-plain" onClick={() => zoom(view.z * 1.25)} disabled={view.z >= 8} aria-label="Zoom in" title="Zoom in (+)">+</button>
        </span>
        <button className={`btn-plain ${picking ? 'on' : ''}`} onClick={() => { setPicking(!picking); setBox(null) }}>{picking ? 'Cancel' : 'Copy text'}</button>
        <button className="btn-plain" onClick={async () => flash((await window.raven.copyNoteImage(url)).error ? 'Couldn’t copy the image' : '✓ Image copied')}>Copy image</button>
        <button className="btn-plain" onClick={() => window.raven.download(file)}>Download</button>
        <button className="btn-plain" autoFocus onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

const VIDEO = /\.(mp4|webm|mov|m4v|ogv)$/i
const AUDIO = /\.(mp3|m4a|wav|ogg|oga|opus|aac)$|voice-note[^/]*\.webm$/i // recorded voice notes are .webm, named voice-note-…

// Hold to record a voice note, release to send; let go away from the button (or press Esc) to cancel.
// Keyboard: hold Space or Enter on the button. Stops by itself after 5 minutes.
function VoiceButton({ onSend, onError }: { onSend: (f: File) => void; onError: (msg: string) => void }) {
  const rec = useRef<{ r: MediaRecorder; chunks: Blob[]; t0: number; cancel: boolean } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const held = useRef(false) // still holding: let go during the microphone prompt and nothing records
  const [secs, setSecs] = useState<number | null>(null)
  const [away, setAway] = useState(false)
  useEffect(() => {
    if (secs === null) return
    const t = setInterval(() => { const r = rec.current; if (!r) return; const s = Math.floor((Date.now() - r.t0) / 1000); setSecs(s); if (s >= 300) stop(false) }, 250)
    return () => clearInterval(t)
  }, [secs === null])
  async function start() {
    if (rec.current) return
    held.current = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!held.current) return stream.getTracks().forEach((t) => t.stop())
      const r = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
      const cur = { r, chunks: [] as Blob[], t0: Date.now(), cancel: false }
      r.ondataavailable = (e) => e.data.size && cur.chunks.push(e.data)
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        if (cur.cancel || Date.now() - cur.t0 < 700) return // a tap, not a recording
        const at = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')
        onSend(new File(cur.chunks, `voice-note-${at}.webm`, { type: 'audio/webm' }))
      }
      r.start()
      rec.current = cur
      setSecs(0)
    } catch { onError('Couldn’t use the microphone. Allow Raven in your computer’s microphone settings.') }
  }
  function stop(cancel: boolean) {
    held.current = false
    const cur = rec.current
    if (!cur) return
    cur.cancel = cancel
    rec.current = null
    setSecs(null); setAway(false)
    cur.r.stop()
  }
  const outside = (e: React.PointerEvent) => { const b = btn.current!.getBoundingClientRect(); return e.clientX < b.left - 30 || e.clientX > b.right + 30 || e.clientY < b.top - 30 || e.clientY > b.bottom + 30 }
  return (
    <>
      {secs !== null && <span className={`voice-rec ${away ? 'away' : ''}`} role="status">● {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')} {away ? 'Release to cancel' : 'Release to send · move away to cancel'}</span>}
      <button ref={btn} className={`attach voice ${secs !== null ? 'on' : ''}`} title="Hold to record a voice note" aria-label="Hold to record a voice note"
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); start() }}
        onPointerMove={(e) => rec.current && setAway(outside(e))}
        onPointerUp={(e) => stop(outside(e))}
        onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start() } else if (e.key === 'Escape') stop(true) }}
        onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); stop(false) } }}
        onBlur={() => stop(true)}>🎤</button>
    </>
  )
}
const fileName = (path?: string) => decodeURIComponent(path?.split('/').pop() ?? 'File')
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

function FileChip({ file, onRemove }: { file: File; onRemove?: () => void }) {
  // Create + revoke in the same effect: StrictMode re-runs effects, which would revoke a URL made in useState.
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file.type.startsWith('image/')) return
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return (
    <div className="file-chip">
      {url ? <img src={url} alt="" /> : <span className="file-icon">📄</span>}
      <div className="file-meta"><b>{file.name}</b><span className="muted">{fmtSize(file.size)}</span></div>
      {onRemove && <button onClick={onRemove} aria-label={`Remove ${file.name}`}>✕</button>}
    </div>
  )
}

function typingText(names: string[]) {
  if (!names.length) return ''
  if (names.length === 1) return `${names[0]} is typing…`
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`
  return 'Several people are typing…'
}

type Actions = {
  jump?: () => void // reply quote → original message
  react: (emoji: string, emojiName?: string, isCustom?: boolean) => void
  pickReaction: (anchor: DOMRect) => void
  reply: () => void
  thread?: () => void
  edit?: () => void
  del?: () => void
  copy: () => void
  note: () => void
  markUnread?: () => void
  pin?: () => void
  forward?: () => void
  remind?: (anchor: DOMRect) => void
  seen?: (anchor: DOMRect) => void
  hidePreview?: () => void
  previews: Record<string, Preview>
  pinned?: boolean
  save: () => void
  saveEdit: (text: string) => void
  cancelEdit: () => void
}

function Message({ m, grouped, time, name, users, me, onRetry, editing, actions, onOpenImage, onUser, onChannel, progress }: {
  m: Msg; grouped: boolean; time: Date; name: (id: string) => string; users: Record<string, User>; me: string; onRetry: () => void
  editing: boolean; actions: Actions; onOpenImage: () => void; onUser?: (id: string, anchor: DOMRect) => void; onChannel?: (id: string) => void; progress?: number
}) {
  const [standup, setStandup] = useState(false) // hooks must run before the early return below
  const [more, setMore] = useState<false | 'up' | 'down'>(false) // 'up' near the bottom of the window so it isn't cut off
  // Standup bot prompts: only today's offers the form, and it says so once today's standup is in.
  const standupToday = !!m.text && /href="[^"]*\/app\/daily-standup(\/|"|\?)/.test(m.text) && toServer(time).slice(0, 10) === toServer(new Date()).slice(0, 10)
  const [standupFilled, setStandupFilled] = useState(false)
  useEffect(() => {
    if (!standupToday) return
    const check = () => void standupDone(me).then(setStandupFilled)
    check()
    window.addEventListener('raven:standup', check)
    return () => window.removeEventListener('raven:standup', check)
  }, [standupToday, me])
  if (m.message_type === 'System') return <div className="msg-system muted">{stripTags(m.text ?? '')}</div>

  const sender = m.is_bot_message && m.bot ? m.bot : m.owner
  const openUser = onUser && !m.is_bot_message ? (e: React.MouseEvent<HTMLElement>) => onUser(sender, e.currentTarget.getBoundingClientRect()) : undefined
  const reply = m.is_reply ? json<{ owner?: string; text?: string; content?: string }>(m.replied_message_details) : null
  const saved = (json<string[]>(m._liked_by) ?? []).includes(me)
  const reactions = Object.values(json<Record<string, { reaction: string; users: string[]; count: number; is_custom?: boolean; emoji_name?: string }>>(m.message_reactions) ?? {})

  return (
    <div className={`msg ${m.owner === me && !m.is_bot_message ? 'mine' : ''} ${more ? 'menu-open' : ''} ${grouped ? 'grouped' : ''} ${m._status ?? ''} ${editing ? 'editing' : ''} ${saved ? 'saved' : ''} ${actions.pinned ? 'pinned' : ''}`}>
      {(saved || actions.pinned) && (
        <div className="saved-label">{actions.pinned && <><Icon name="pin" size={12} /> Pinned</>}{actions.pinned && saved && ' · '}{saved && <><Icon name="bookmark" size={12} filled /> Saved for later</>}</div>
      )}
      {!m._status && !editing && (
        <div className="msg-actions" role="toolbar" aria-label="Message actions">
          <div className="ma-group ma-reactions" aria-label="Quick reactions">
            {getPrefs().quick.map(([e, n]) => <button key={e} title={`React :${n}:`} onClick={() => actions.react(e, n)}>{e}</button>)}
            <button className="ma-icon" title="Add reaction — all emoji & custom" onClick={(e) => actions.pickReaction(e.currentTarget.getBoundingClientRect())}><Icon name="smilePlus" /></button>
          </div>
          <span className="ma-sep" aria-hidden />
          <div className="ma-group ma-tools" aria-label="Actions">
            <button className="ma-icon" title="Reply" onClick={actions.reply}><Icon name="reply" /></button>
            {actions.thread && <button className="ma-icon" title="Reply in thread" onClick={actions.thread}><Icon name="thread" /></button>}
            {actions.forward && <button className="ma-icon" title="Forward" onClick={actions.forward}><Icon name="forward" /></button>}
            {actions.remind && <button className="ma-icon" title="Remind me about this" onClick={(e) => actions.remind!(e.currentTarget.getBoundingClientRect())}><Icon name="clock" /></button>}
            <button className={`ma-icon ${saved ? 'on' : ''}`} title={saved ? 'Remove from Later' : 'Save for later'} onClick={actions.save}><Icon name="bookmark" filled={saved} /></button>
            <button className="ma-icon" title="More actions" aria-haspopup="menu" aria-expanded={!!more}
              onClick={(e) => setMore(more ? false : window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < 300 ? 'up' : 'down')}><Icon name="more" /></button>
          </div>
          {more && (
            <>
              <div className="menu-backdrop" onClick={() => setMore(false)} />
              <div className={`menu ma-menu ${more}`} role="menu" onClick={() => setMore(false)} onKeyDown={(e) => e.key === 'Escape' && setMore(false)}>
                {m.message_type === 'Text' && <button role="menuitem" onClick={actions.copy}><Icon name="copy" size={16} /> Copy text</button>}
                <button role="menuitem" onClick={actions.note}><Icon name="note" size={16} /> Add to notes</button>
                {actions.pin && <button role="menuitem" onClick={actions.pin}><Icon name="pin" size={16} /> {actions.pinned ? 'Unpin from channel' : 'Pin to channel'}</button>}
                {actions.markUnread && <button role="menuitem" onClick={actions.markUnread}><Icon name="unread" size={16} /> Mark unread from here</button>}
                {actions.seen && <button role="menuitem" onClick={(e) => actions.seen!(e.currentTarget.getBoundingClientRect())}><Icon name="eye" size={16} /> Seen by…</button>}
                {actions.edit && m.owner === me && m.message_type === 'Text' && <button role="menuitem" onClick={actions.edit}><Icon name="edit" size={16} /> Edit message</button>}
                {actions.del && m.owner === me && <><div className="menu-sep" /><button role="menuitem" className="danger" onClick={actions.del}><Icon name="trash" size={16} /> Delete message</button></>}
              </div>
            </>
          )}
        </div>
      )}
      <div className="msg-gutter">
        {grouped ? <span className="msg-hover-time">{fmtTime(time)}</span>
          : <button className="user-btn" onClick={openUser} disabled={!openUser} aria-label={`View ${name(sender)}'s profile`}><Avatar name={name(sender)} image={users[sender]?.user_image} size={36} status={users[sender]?.custom_status} /></button>}
      </div>
      <div className="msg-main">
        {!grouped && (
          <div className="msg-head">
            <button className="user-btn" onClick={openUser} disabled={!openUser}><b>{name(sender)}</b></button>{users[sender]?.custom_status?.startsWith('🌴') && <span className="on-leave" title={users[sender]?.custom_status}> <LeaveIcon size={16} /></span>} <span className="muted msg-time">{fmtTime(time)}</span>
            {m.is_forwarded ? <span className="muted msg-fwd">↪ Forwarded</span> : null}
          </div>
        )}
        {reply && (
          <button className="msg-reply" onClick={actions.jump} disabled={!actions.jump} title={actions.jump ? 'Go to the original message' : undefined}>
            <b>{name(reply.owner ?? '')}</b>
            <span>{stripFlash(stripTags(reply.text ?? reply.content ?? '')).slice(0, 200)}</span>
          </button>
        )}
        {editing ? <EditBox initial={sanitize(m.text ?? '')} onSave={actions.saveEdit} onCancel={actions.cancelEdit} />
          : m.message_type === 'Text' && m.text && (
            // Standup links open the in-app form instead of the browser.
            <div className="msg-text" dangerouslySetInnerHTML={{ __html: cheatToEmoji(flashHtml(sanitize(m.text, me), m.owner === me)) }}
              onClickCapture={(e) => {
                const a = (e.target as HTMLElement).closest('a')
                if (a && STANDUP_LINK.test(a.getAttribute('href') ?? '')) { e.preventDefault(); setStandup(true) }
                const mention = (e.target as HTMLElement).closest<HTMLElement>('.mention[data-id]')
                if (mention?.dataset.type === 'channelMention') onChannel?.(mention.dataset.id!)
                else if (mention && onUser) onUser(mention.dataset.id!, mention.getBoundingClientRect())
              }} />
          )}
        {standupToday && !standup && (standupFilled
          ? <div className="standup-done">✓ Today’s standup submitted · <button className="link" onClick={() => setStandup(true)}>View / edit</button></div>
          : <button className="btn-save standup-open" onClick={() => setStandup(true)}>📝 Fill standup here</button>)}
        {standup && <StandupCard me={me} onClose={() => setStandup(false)} />}
        {m._files && <div className="attachments">{m._files.map((f, i) => <FileChip key={i} file={f} />)}</div>}
        {m.message_type === 'Image' && (
          <button className="msg-img-btn" onClick={onOpenImage} aria-label={`Open ${fileName(m.file)}`}>
            <img className="msg-img" src={fileUrl(m.file_thumbnail || m.file)} alt="" loading="lazy" />
          </button>
        )}
        {m.message_type === 'File' && AUDIO.test(m.file ?? '') && (
          <div className="msg-audio">
            <span aria-hidden>🎤</span>
            <audio src={fileUrl(m.file)} controls preload="metadata" aria-label="Voice note" />
          </div>
        )}
        {m.message_type === 'File' && VIDEO.test(m.file ?? '') && !AUDIO.test(m.file ?? '') && (
          <div className="msg-video">
            <video src={fileUrl(m.file)} controls preload="metadata" playsInline />
            <button className="link msg-video-dl" onClick={() => m.file && window.raven.download(m.file)}>⤓ {fileName(m.file)}</button>
          </div>
        )}
        {m.message_type === 'File' && !VIDEO.test(m.file ?? '') && !AUDIO.test(m.file ?? '') && (
          <button className="msg-file" onClick={() => m.file && window.raven.download(m.file)} title="Download">
            <span className="file-icon">📄</span> <b>{fileName(m.file)}</b> <span className="muted">⤓</span>
          </button>
        )}
        {m.link_doctype && m.link_document && <DocLink doctype={m.link_doctype} name={m.link_document} />}
        {m.message_type === 'Poll' && !m._status && <PollCard messageId={m.name} users={users} me={me} />}
        {m.is_edited ? <span className="muted msg-edited">(edited)</span> : null}
        {!m.hide_link_preview && <LinkPreviews links={m.links} previews={actions.previews} onHide={actions.hidePreview} />}
        {m.is_thread && actions.thread ? <ThreadLink id={m.name} onClick={actions.thread} /> : null}
        {reactions.length > 0 && (
          <div className="reactions">
            {reactions.map((r) => (
              <button key={r.reaction} className={`reaction ${r.users?.includes(me) ? 'mine' : ''}`}
                data-tip={`${r.users?.map((u) => name(u).trim()).join(', ')}\nreacted with ${r.emoji_name ? `:${r.emoji_name}:` : r.is_custom ? 'a custom emoji' : r.reaction}`}
                aria-label={`${r.users?.map((u) => name(u).trim()).join(', ')} reacted with ${r.emoji_name ?? r.reaction}`}
                onClick={() => actions.react(r.reaction, r.emoji_name, !!r.is_custom)}>
                {r.is_custom ? <img src={fileUrl(r.reaction)} alt="" /> : r.reaction} {r.count}
              </button>
            ))}
            {!m._status && <button className="reaction add" title="Add reaction" aria-label="Add reaction"
              onClick={(e) => actions.pickReaction(e.currentTarget.getBoundingClientRect())}><Icon name="smilePlus" size={15} /></button>}
          </div>
        )}
        {progress !== undefined && (
          <div className="upload-progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${Math.max(3, progress * 100)}%` }} />
            <span>{progress >= 1 ? 'Processing…' : `Uploading ${m._files!.length > 1 ? `${m._files!.length} files` : m._files![0].name}…${progress > 0 ? ` ${Math.round(progress * 100)}%` : ''}`}</span>
          </div>
        )}
        {m._status === 'failed' && <RetryNote at={m._retryAt} onRetry={onRetry} />}
        {m._status === 'queued' && <div className="queued-note" role="status">🕓 Waiting for connection · sends automatically</div>}
      </div>
    </div>
  )
}

// ERP document card, like Raven web: title and preview fields from the server, open in the ERP or copy the link.
type DocPreview = { preview_title?: string; raven_document_link?: string; [label: string]: string | null | undefined }
const docPreviews = new Map<string, Promise<DocPreview | null>>() // one fetch per document per session
const DOC_KEYS = ['preview_image', 'preview_title', 'id', 'creation', 'raven_document_link', 'doctype']
function DocLink({ doctype, name }: { doctype: string; name: string }) {
  const [p, setP] = useState<DocPreview | null>(null)
  useEffect(() => {
    const key = `${doctype}\n${name}`
    if (!docPreviews.has(key)) docPreviews.set(key, api<DocPreview | null>('raven.api.document_link.get_preview_data', { doctype, docname: name }).catch(() => { docPreviews.delete(key); return null }))
    let live = true
    docPreviews.get(key)!.then((d) => live && setP(d))
    return () => { live = false }
  }, [doctype, name])
  const url = p?.raven_document_link ?? `${window.raven.server()}/desk/${doctype.toLowerCase().replace(/ /g, '-')}/${encodeURIComponent(name)}`
  const fields = Object.entries(p ?? {}).filter(([k, v]) => v && !DOC_KEYS.includes(k)).map(([k, v]) => [k, stripTags(String(v))])
  return (
    <div className="doc-link">
      <a href={url} target="_blank" rel="noreferrer" className="doc-link-main" title="Open in ERP">
        <span className="doc-link-type muted">{doctype} <span className="doc-link-sep" /> {name}</span>
        {p?.preview_title && p.preview_title !== name && <b>{p.preview_title}</b>}
        {fields.length > 0 && <span className="doc-link-fields muted">{fields.map(([k, v]) => <span key={k}>{k}: <b>{v}</b></span>)}</span>}
      </a>
      <div className="doc-link-acts">
        <a href={url} target="_blank" rel="noreferrer" className="doc-link-btn" title="Open in ERP" aria-label="Open in ERP">↗</a>
        <button className="doc-link-btn" title="Copy link" aria-label="Copy link" onClick={() => navigator.clipboard.writeText(url)}><Icon name="copy" size={16} /></button>
      </div>
    </div>
  )
}

const FORMAT_BUTTONS: [FormatKind, string, string][] = [
  ['bold', 'B', `Bold (${kbd('⌘B')})`], ['italic', 'I', `Italic (${kbd('⌘I')})`], ['strike', 'S', `Strikethrough (${kbd('⌘⇧X')})`],
  ['link', '🔗', `Link (${kbd('⌘⇧U')})`], ['quote', '❝', 'Quote (type > and space)'], ['code', '</>', `Code (${kbd('⌘E')})`], ['codeblock', '{ }', 'Code block (type ```)']
]

// Read receipts: members whose last visit is after the message (server excludes people who hide receipts).
function SeenBy({ messageId, anchor, name, users, onClose }: {
  messageId: string; anchor: DOMRect; name: (id: string) => string; users: Record<string, User>; onClose: () => void
}) {
  const [readers, setReaders] = useState<string[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api<{ user_id: string }[]>('raven.api.raven_message.get_message_readers', { message_id: messageId })
      .then((r) => setReaders((r ?? []).map((x) => x.user_id))).catch((e) => setError(e.message))
  }, [messageId])
  const W = 260
  const left = Math.min(Math.max(8, anchor.right - W), window.innerWidth - W - 8)
  const below = anchor.bottom + 300 < window.innerHeight
  return (
    <>
      <div className="menu-backdrop" onClick={onClose} />
      <div className="menu when-menu seen-by" role="dialog" aria-label="Seen by" onKeyDown={(e) => e.key === 'Escape' && onClose()}
        style={{ left, width: W, ...(below ? { top: anchor.bottom + 4 } : { bottom: window.innerHeight - anchor.top + 4 }) }}>
        <div className="mention-title muted">👁 Seen by {readers ? readers.length : ''}</div>
        <ErrorNote text={error} />
        {!readers && !error && <div className="sr-empty muted">Loading…</div>}
        {readers?.length === 0 && <div className="sr-empty muted">No one has seen this yet.</div>}
        <div className="seen-list">
          {readers?.map((id) => (
            <div key={id} className="seen-row"><Avatar name={name(id)} image={users[id]?.user_image} size={22} /> {name(id)}</div>
          ))}
        </div>
      </div>
    </>
  )
}

// "Not sent" line with a live countdown to the next automatic retry and a Retry now button.

function RetryNote({ at, onRetry }: { at?: number; onRetry: () => void }) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!at) return
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [at])
  const secs = at ? Math.max(0, Math.ceil((at - Date.now()) / 1000)) : 0
  return (
    <div className="retry-note" role="status">
      <span>⚠️ Not sent{at ? (navigator.onLine ? ` · retrying in ${secs}s` : ' · offline, will send when you’re back online') : ''}</span>
      <button className="retry-btn" onClick={onRetry}>↻ Retry now</button>
    </div>
  )
}

// "💬 3 replies" under a thread's root message.
function ThreadLink({ id, onClick }: { id: string; onClick: () => void }) {
  const [n, setN] = useState<number | null>(null)
  useEffect(() => {
    api<number>('raven.api.threads.get_number_of_replies', { thread_id: id }).then((r) => setN(typeof r === 'number' ? r : null)).catch(() => {})
  }, [id])
  return <button className="thread-link" onClick={onClick}>💬 {n === null ? 'View thread' : n === 0 ? 'Reply in thread' : `${n} ${n === 1 ? 'reply' : 'replies'}`}</button>
}

function EditBox({ initial, onSave, onCancel }: { initial: string; onSave: (html: string) => void; onCancel: () => void }) {
  const ed = useRef<RichHandle>(null)
  const save = () => onSave(ed.current!.empty() ? '' : ed.current!.html())
  return (
    <div className="edit-box">
      <RichInput ref={ed} initialHtml={initial} autoFocus label="Edit message" onEnter={save}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel() } }} />
      <div className="edit-actions">
        <span className="muted">Escape to cancel · Enter to save</span>
        <button className="btn-plain" onClick={onCancel}>Cancel</button>
        <button className="btn-save" onClick={save}>Save</button>
      </div>
    </div>
  )
}
