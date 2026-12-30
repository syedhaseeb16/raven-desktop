// Realtime connection to Frappe's socket.io. Lives in main so we can set Cookie + Origin.
import { session } from 'electron'
import { io, Socket } from 'socket.io-client'
import { CONFIG } from './config'
import { serverUrl, siteName } from './server'

const CH = 'Raven Channel'
let socket: Socket | null = null
export type Slot = 'main' | 'thread'
const viewing: Record<Slot, string | null> = { main: null, thread: null }
const lastTyping = new Map<string, number>()

export async function connectSocket(emit: (event: string, data: any) => void) {
  disconnectSocket()
  const ses = session.fromPartition(CONFIG.SESSION_PARTITION)
  const url = serverUrl()
  const sid = url && (await ses.cookies.get({ url, name: 'sid' }))[0]?.value
  if (!sid) return
  const site = await siteName().catch(() => '')
  if (!site) return console.warn('[socket] site name unknown; live updates start on the next sign-in')
  socket = io(`${url}/${site}`, {
    path: CONFIG.SOCKET_PATH,
    transports: ['websocket'],
    extraHeaders: { Cookie: `sid=${sid}`, Origin: url, 'User-Agent': ses.getUserAgent() },
    reconnectionDelayMax: 10_000
  })
  let connectedBefore = false
  socket.on('connect', () => {
    console.log('[socket] connected')
    // Rooms are not remembered across reconnects.
    socket!.emit('doctype_subscribe', 'Raven User')
    for (const id of Object.values(viewing)) if (id) join(id)
    emit('socket:connect', { reconnect: connectedBefore })
    connectedBefore = true
  })
  socket.on('disconnect', (reason) => emit('socket:disconnect', { reason }))
  socket.on('connect_error', (e: any) => console.error('[socket] connect_error:', e.message, e.description?.message ?? e.description ?? '', e.context?.statusCode ?? ''))
  socket.on('disconnect', (reason) => console.warn('[socket] disconnected:', reason))
  socket.onAny((event, data) => {
    if (event !== 'eval_js') emit(event, data) // never eval server payloads
  })
}

// After sleep the old connection can look alive but be dead (no new messages until a restart): reconnect now.
// The 'connect' handler then rejoins rooms and tells the app to reload what it missed.
export function wakeSocket() {
  socket?.disconnect().connect()
}

export function disconnectSocket() {
  socket?.removeAllListeners()
  socket?.disconnect()
  socket = null
  viewing.main = viewing.thread = null
}

function join(id: string) {
  socket?.emit('doc_subscribe', CH, id) // message_created/edited/deleted/reacted
  socket?.emit('doc_open', CH, id) // raven_channel_typers
  socket?.emit('raven_channel_get_typers', id)
}

export function viewChannel(id: string | null, slot: Slot = 'main') {
  const prev = viewing[slot]
  if (prev === id) return
  viewing[slot] = id
  if (prev && !Object.values(viewing).includes(prev)) {
    socket?.emit('raven_channel_typing_stopped', prev)
    socket?.emit('doc_close', CH, prev)
    socket?.emit('doc_unsubscribe', CH, prev)
  }
  if (id) join(id)
}

export function typing(id: string) {
  if (Date.now() - (lastTyping.get(id) ?? 0) < 3000) return
  socket?.emit('raven_channel_typing', id)
  lastTyping.set(id, Date.now())
}

export function typingStopped(id: string) {
  socket?.emit('raven_channel_typing_stopped', id)
  lastTyping.delete(id)
}
