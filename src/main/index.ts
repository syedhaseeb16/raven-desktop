import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, Menu, nativeImage, net, Notification, powerMonitor, protocol, session, shell, Tray } from 'electron'
import { randomUUID } from 'crypto'
import { createWorker } from 'tesseract.js'
import { mkdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { CONFIG } from './config'
import { friendlyError } from './errors'
import { isNewer, parseUpdateDoc } from './updateCheck'
import { serverTimeZone, serverUrl, setServer } from './server'
import { Attach, call, currentSession, login, logout, upload } from './raven'
import { showToast } from './toast'
import { connectSocket, disconnectSocket, wakeSocket, Slot, typing, typingStopped, viewChannel } from './socket'

// One running copy: a second launch just brings the existing window forward. Packaged builds only: in dev,
// electron-vite restarts Electron while the old copy is still quitting, and the lock would kill the new one.
if (app.isPackaged && !app.requestSingleInstanceLock()) app.quit()

let mainWin: BrowserWindow | null = null
let tray: Tray | null = null
let appQuitting = false // true once the user really quits (Cmd+Q / tray Quit), so close stops meaning "hide"

function showWindow() {
  if (appQuitting) return // Dock click during the 2 s quit: don't open a window that dies right away
  if (!mainWin || mainWin.isDestroyed()) return createWindow()
  if (mainWin.webContents.isCrashed()) mainWin.webContents.reload() // page died while hidden → black window
  if (mainWin.isMinimized()) mainWin.restore()
  mainWin.show()
  mainWin.focus()
}

const broadcast = (event: string, data: any) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('socket:event', event, data))
const startRealtime = () => connectSocket(broadcast).catch((e) => console.error('[socket]', e))

// Presence heartbeat: active on focus + every 5 min, inactive 5 min after blur and on quit.
const setActive = (active: boolean) => call('raven.api.user_availability.refresh_user_active_state', { deactivate: !active }, 'POST').catch(() => {})
let loggedIn = false
let awayTimer: NodeJS.Timeout | undefined
setInterval(() => loggedIn && BrowserWindow.getFocusedWindow() && setActive(true), 5 * 60_000)

// raven-file://host/private/files/x.png → proxied with the session cookie
protocol.registerSchemesAsPrivileged([
  { scheme: 'raven-file', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'raven-note', privileges: { standard: true, secure: true } }
])

// Note images (pasted, dropped or inserted in Notes): files in the app's data folder, shown as raven-note://img/<uuid>.<ext>.
// Kept out of localStorage, which only holds a few MB. shortcut: images of deleted notes stay on disk; add cleanup if it grows.
const noteDir = () => join(app.getPath('userData'), 'note-images')
const NOTE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }
const noteFile = (url: string) => {
  const name = /^raven-note:\/\/img\/([0-9a-f-]{36}\.(png|jpg|gif|webp))$/.exec(url)?.[1]
  return name ? join(noteDir(), name) : null
}

// Errors thrown across IPC get an ugly prefix, so return { error } instead (raw codes made friendly: errors.ts).
const handle = (channel: string, fn: (...args: any[]) => Promise<any>) =>
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { data: await fn(...args) }
    } catch (e: any) {
      console.error(`[ipc] ${channel}${typeof args[0] === 'string' ? ` ${args[0]}` : ''}`, e?.message ?? e)
      return { error: friendlyError(e?.message || String(e)) }
    }
  })

function createWindow() {
  const win = (mainWin = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    // macOS: traffic lights inset over our own title bar. Windows/Linux: frameless title bar with native buttons
    // drawn over it (titleBarOverlay); the renderer sends the theme's colour via app:titlebar.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin' ? {} : { titleBarOverlay: { color: '#3f0e40', symbolColor: '#ffffff', height: 38 } }),
    autoHideMenuBar: true,
    icon: process.platform === 'darwin' ? undefined : join(__dirname, '../../resources/icon.png'),
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      partition: CONFIG.SESSION_PARTITION,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false // minimized / hidden to tray: keep handling realtime events and notifications promptly
    }
  }))
  win.once('ready-to-show', () => win.show())
  // Closing hides to the tray so the socket stays up and notifications keep coming. Quit from the tray or Cmd+Q.
  win.on('close', (e) => {
    if (appQuitting) return
    e.preventDefault()
    // macOS: hiding a full-screen window leaves an empty black Space behind. Leave full screen, then hide.
    if (win.isFullScreen()) { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false) }
    else win.hide()
  })
  // Black window = the page's process died (often while hidden in the tray). Reload it instead of showing an empty frame.
  win.webContents.on('render-process-gone', (_e, d) => {
    console.error('renderer gone:', d.reason)
    if (d.reason !== 'clean-exit' && !appQuitting) setTimeout(() => !win.isDestroyed() && win.webContents.reload(), 500)
  })
  win.on('focus', () => { clearTimeout(awayTimer); if (loggedIn) setActive(true) })
  win.on('blur', () => { awayTimer = setTimeout(() => loggedIn && setActive(false), 5 * 60_000) })
  // Open links in the system browser; never navigate the app window away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  // Right-click / two-finger click: Cut, Copy, Paste like any Mac app (Electron has no menu by default).
  // The app's own menus (channel rows, note images) call preventDefault, so this doesn't fire there.
  win.webContents.on('context-menu', (_e, p) => {
    const f = p.editFlags
    const items: Electron.MenuItemConstructorOptions[] = [
      ...(p.isEditable ? [{ role: 'cut' as const, enabled: f.canCut }] : []),
      ...(p.selectionText.trim() || p.isEditable ? [{ role: 'copy' as const, enabled: f.canCopy }] : []),
      ...(p.isEditable ? [{ role: 'paste' as const, enabled: f.canPaste }, { type: 'separator' as const }, { role: 'selectAll' as const }] : []),
      ...(p.mediaType === 'image' ? [{ label: 'Copy image', click: () => win.webContents.copyImageAt(p.x, p.y) }] : []),
      ...(p.linkURL ? [{ type: 'separator' as const }, { label: 'Copy link', click: () => clipboard.writeText(p.linkURL) }] : [])
    ]
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win })
  })

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

if (process.platform === 'win32') app.setAppUserModelId('pk.sarmaaya.raven-desktop') // needed for Windows notifications

let lastBadge = 0
// 16×16 red circle for the Windows taskbar overlay, drawn as raw BGRA.
function redDot() {
  const size = 16
  const buf = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5)
    const a = Math.max(0, Math.min(1, 8 - d)) // anti-aliased edge
    buf.set([0x53 * a, 0x25 * a, 0xcd * a, 255 * a].map(Math.round), (y * size + x) * 4)
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size })
}

// Author: Syed Haseeb Ul Hussan, Software Engineer — powered by Sarmaaya Digital.
const CREDITS = 'Developed by Syed Haseeb · Powered by Sarmaaya Digital (sarmaaya.pk)'

app.whenReady().then(() => {
  app.setAboutPanelOptions({
    applicationName: 'Raven',
    applicationVersion: app.getVersion(),
    credits: CREDITS,
    copyright: '© 2026 Sarmaaya Digital',
    website: 'https://sarmaaya.pk',
    authors: ['Syed Haseeb Ul Hussan, Software Engineer'] // Linux only
  })
  ipcMain.on('server:get', (e) => { e.returnValue = serverUrl() })
  ipcMain.on('server:tz', (e) => { e.returnValue = serverTimeZone() })
  handle('server:set', setServer)
  handle('auth:session', async () => {
    const user = await currentSession()
    if (user) { loggedIn = true; startRealtime(); setActive(true) }
    return user
  })
  handle('auth:login', async (...args: Parameters<typeof login>) => {
    const r = await login(...args)
    if (r.ok) { loggedIn = true; startRealtime(); setActive(true) }
    return r
  })
  handle('auth:logout', async () => {
    loggedIn = false
    disconnectSocket()
    await setActive(false)
    return logout()
  })
  ipcMain.on('socket:view', (_e, id: string | null, slot?: Slot) => viewChannel(id, slot === 'thread' ? 'thread' : 'main'))
  ipcMain.on('socket:typing', (_e, id: string) => typing(id))
  ipcMain.on('socket:typing-stopped', (_e, id: string) => typingStopped(id))
  handle('file:upload', (name: string, type: string, bytes: ArrayBuffer, attach?: Attach, progressId?: string) =>
    upload(name, type, bytes, attach?.doctype === 'Raven User' && attach.fieldname === 'user_image' && typeof attach.docname === 'string' ? attach : undefined,
      typeof progressId === 'string' ? (fraction) => broadcast('upload:progress', { id: progressId, fraction }) : undefined))
  // Desktop notification from the main process so we learn when macOS refuses it (unsigned builds aren't allowed
  // to notify until the user enables them). Silent: the renderer plays its own sound. Resolves '' or the error.
  // Desktop notification. Tries the OS first; if the OS refuses (unsigned macOS builds aren't allowed until signed),
  // shows Raven's own pop-up with the icon and preview instead. Silent: the renderer plays the chosen tone.
  // Resolves '' (system notification) or 'toast: <why>' (Raven pop-up shown).
  handle('app:notify', (id: string, title: string, body: string) => new Promise<string>((resolve) => {
    const open = () => { showWindow(); broadcast('notification:click', id) }
    const fallback = (why: string) => {
      showToast(String(title).slice(0, 200), String(body).slice(0, 300), open)
      if (process.platform === 'darwin' && !mainWin?.isFocused()) app.dock?.bounce('informational')
      resolve(`toast: ${why}`)
    }
    if (!Notification.isSupported()) return fallback('not supported')
    const n = new Notification({ title, body, silent: true, icon: process.platform === 'darwin' ? undefined : join(__dirname, '../../resources/icon.png') })
    n.on('show', () => resolve(''))
    n.on('failed', (_e, err) => fallback(err || 'failed'))
    n.on('click', open)
    n.show()
  }))
  ipcMain.on('app:notification-settings', () => {
    shell.openExternal(process.platform === 'darwin' ? 'x-apple.systempreferences:com.apple.Notifications-Settings.extension' : 'ms-settings:notifications')
  })
  // Launch at login: get (no arg) or set.
  handle('app:login-item', async (open?: boolean) => {
    if (typeof open === 'boolean') app.setLoginItemSettings({ openAtLogin: open })
    return app.getLoginItemSettings().openAtLogin
  })
  // Downloads go through the window's session, so private files carry the sid cookie. Electron shows a save dialog.
  ipcMain.on('file:download', (e, path: string) => {
    if (/^\/(private\/)?files\//.test(path)) e.sender.downloadURL(serverUrl() + path)
  })
  ipcMain.on('app:badge', (_e, n: number) => {
    app.setBadgeCount(n) // macOS dock / Linux launcher
    if (process.platform === 'win32' && mainWin && !mainWin.isDestroyed()) {
      mainWin.setOverlayIcon(n ? redDot() : null, n ? `${n} unread` : '') // taskbar badge
      if (n > lastBadge && !mainWin.isFocused()) mainWin.flashFrame(true)
    }
    lastBadge = n
    tray?.setTitle(n ? String(n) : '') // macOS menu-bar count
    tray?.setToolTip(n ? `Raven — ${n} unread` : 'Raven')
  })
  ipcMain.on('app:version', (e) => { e.returnValue = app.getVersion() })
  ipcMain.on('app:focus', showWindow) // e.g. a notification was clicked
  ipcMain.on('app:titlebar', (_e, color: string, symbolColor: string) => {
    if (process.platform !== 'darwin' && mainWin && !mainWin.isDestroyed() && /^#[0-9a-f]{6}$/i.test(color)) mainWin.setTitleBarOverlay({ color, symbolColor })
  })
  // Renderer may only call Raven APIs and a few read-only Frappe helpers.
  handle('api:call', (method: string, args?: Record<string, any>, verb?: 'GET' | 'POST') => {
    const ok = /^(raven\.api\.[\w.]+|frappe\.auth\.get_logged_user)$/.test(method) ||
      (method === 'frappe.client.set_value' && ['Raven Message', 'Raven User', 'Raven Channel'].includes(args?.doctype)) ||
      // Your own mute / notification switch on a channel membership; nothing else on that doctype.
      (method === 'frappe.client.set_value' && args?.doctype === 'Raven Channel Member' && args?.fieldname && typeof args.fieldname === 'object' &&
        Object.keys(args.fieldname).every((k) => k === 'muted' || k === 'allow_notifications')) ||
      (method === 'frappe.client.get' && args?.doctype === 'Raven Message') || // server still checks read permission
      // In-app daily standup form (the bot links to /app/daily-standup/new). Only this doctype; server checks Employee perms.
      (['frappe.client.get_list', 'frappe.client.set_value'].includes(method) && args?.doctype === 'Daily Standup') ||
      // Read-only, permission-filtered by the server (employees see only their own): powers the automatic leave status.
      (method === 'frappe.client.get_list' && ['Leave Application', 'Employee'].includes(args?.doctype)) ||
      // Workspace custom emoji: list, and add (Raven User may create; server stamps the owner).
      (method === 'frappe.client.get_list' && args?.doctype === 'Raven Custom Emoji') ||
      (method === 'frappe.client.insert' && args?.doc?.doctype === 'Raven Custom Emoji') ||
      (method === 'frappe.client.insert' && args?.doc?.doctype === 'Daily Standup') ||
      // Join a thread before replying in it ("X joined."); the server only lets you add yourself to a thread of your channel.
      (method === 'frappe.client.insert' && args?.doc?.doctype === 'Raven Channel Member' && Object.keys(args.doc).every((k) => ['doctype', 'channel_id', 'user_id'].includes(k))) ||
      // Scheduled messages (own rows only, server enforces if_owner): create / reschedule / cancel.
      (method === 'frappe.client.delete' && args?.doctype === 'Raven Scheduled Message') ||
      (method === 'frappe.client.insert' && args?.doc?.doctype === 'Raven Scheduled Message') ||
      (method === 'frappe.client.set_value' && args?.doctype === 'Raven Scheduled Message' && args?.fieldname && typeof args.fieldname === 'object' &&
        Object.keys(args.fieldname).every((k) => ['scheduled_time', 'text', 'status', 'channel', 'message'].includes(k)))
    if (!ok) throw new Error(`Blocked method: ${method}`)
    return call(method, args, verb)
  })

  const ses = session.fromPartition(CONFIG.SESSION_PARTITION)
  handle('note:image', async (type: string, bytes: ArrayBuffer) => {
    const ext = NOTE_TYPES[type]
    if (!ext) throw new Error('Only PNG, JPEG, GIF or WebP images can go in a note')
    if (bytes.byteLength > 25e6) throw new Error('That image is over 25 MB')
    await mkdir(noteDir(), { recursive: true })
    const name = `${randomUUID()}.${ext}`
    await writeFile(join(noteDir(), name), Buffer.from(bytes))
    return `raven-note://img/${name}`
  })
  // A note image (raven-note://) or a chat image from the server (raven-file:// → /files or /private/files only).
  async function imageFrom(url: string) {
    const file = noteFile(url)
    const path = url.startsWith('raven-file://') ? new URL(url).pathname : ''
    const res = /^\/(private\/)?files\//.test(path) ? await ses.fetch(serverUrl() + path, { credentials: 'include' }) : null
    const img = file ? nativeImage.createFromPath(file) : res?.ok ? nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer())) : null
    if (!img || img.isEmpty()) throw new Error('Image not found')
    return img
  }
  handle('note:copy-image', async (url: string) => {
    const img = await imageFrom(url)
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(img.toPNG())], { type: 'image/png' }) })])
  })
  // Text from (part of) an image, copied to the clipboard. rect is in the image's own pixels.
  // shortcut: English only, and the language data downloads once (~4 MB) on first use; bundle it if offline use matters.
  let ocr: ReturnType<typeof createWorker> | null = null
  handle('image:ocr', async (url: string, rect?: Electron.Rectangle) => {
    let img = await imageFrom(url)
    if (rect) img = img.crop(rect)
    ocr ??= createWorker('eng', 1, { cachePath: join(app.getPath('userData'), 'ocr') }).catch((e) => { ocr = null; throw e })
    const { data } = await (await ocr).recognize(img.toPNG())
    const text = data.text.trim()
    if (text) clipboard.writeText(text)
    return text
  })
  ses.protocol.handle('raven-note', async (req) => {
    const file = noteFile(req.url)
    const ext = file?.split('.').pop() ?? ''
    if (!file) return new Response('Not found', { status: 404 })
    try { return new Response(await readFile(file), { headers: { 'content-type': Object.keys(NOTE_TYPES).find((t) => NOTE_TYPES[t] === ext)! } }) }
    catch { return new Response('Not found', { status: 404 }) }
  })
  ses.protocol.handle('raven-file', (req) => {
    const { pathname, search } = new URL(req.url)
    if (!/^\/(private\/)?files\//.test(pathname)) return new Response('Not found', { status: 404 })
    const range = req.headers.get('range') // videos seek with Range requests
    return ses.fetch(serverUrl() + pathname + search, { credentials: 'include', headers: range ? { Range: range } : undefined })
  })
  createWindow()
  createTray()
  setTimeout(checkForUpdate, 4000) // after the window is up
  app.on('activate', showWindow) // Dock icon click
  // Laptop opened / screen unlocked: reconnect so new messages show without a manual refresh.
  powerMonitor.on('resume', wakeSocket)
  powerMonitor.on('unlock-screen', wakeSocket)
  app.on('second-instance', showWindow)
})

function createTray() {
  // Template image: macOS tints it for light/dark menu bars. Path works in dev (out/main) and inside app.asar.
  // Windows/Linux trays show colour icons, so use the app icon there.
  const icon = process.platform === 'darwin'
    ? nativeImage.createFromPath(join(__dirname, '../../resources/trayTemplate.png'))
    : nativeImage.createFromPath(join(__dirname, '../../resources/icon.png')).resize({ width: 32, height: 32 })
  icon.setTemplateImage(process.platform === 'darwin')
  tray = new Tray(icon)
  tray.setToolTip('Raven')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Raven', click: showWindow },
    { label: 'About Raven', click: () => app.showAboutPanel() },
    { label: CREDITS, enabled: false },
    { type: 'separator' },
    { label: 'Quit Raven', role: 'quit' }
  ]))
  tray.on('click', () => process.platform !== 'darwin' && showWindow()) // macOS opens the menu instead
}

// On launch: if the update doc lists a higher version than this app, ask to update. Silent when offline or unreadable.
async function checkForUpdate() {
  if (!CONFIG.UPDATE_DOC) return // not set up for this build (.env)
  try {
    const r = await net.fetch(CONFIG.UPDATE_DOC, { signal: AbortSignal.timeout(10_000) })
    const info = r.ok ? parseUpdateDoc(await r.text()) : null
    if (!info || !isNewer(info.version, app.getVersion())) return
    const link = info.link ?? CONFIG.DOWNLOAD_URL
    const win = mainWin && !mainWin.isDestroyed() ? mainWin : null
    const opts = {
      type: 'info' as const,
      title: 'Update available',
      message: `Raven ${info.version} is available`,
      detail: `You have version ${app.getVersion()}.${info.notes ? `\n\nWhat's new:\n${info.notes}` : ''}\n\nDownload the new installer, quit Raven, then install it.`,
      buttons: ['Download update', 'Later'],
      defaultId: 0,
      cancelId: 1
    }
    const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
    if (response === 0 && link) shell.openExternal(link)
  } catch (e: any) {
    console.error('update check:', e?.message ?? e)
  }
}

let quitting = false
// Chromium writes localStorage (last open chat, prefs, notes, drafts) lazily: flush it on every way out.
const flush = () => session.fromPartition(CONFIG.SESSION_PARTITION).flushStorageData()
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.on(sig, () => { flush(); app.quit() })
app.on('before-quit', (e) => {
  appQuitting = true
  flush()
  if (!loggedIn || quitting) return
  e.preventDefault() // tell the server we went away, then quit (max 2 s)
  quitting = true
  Promise.race([setActive(false), new Promise((r) => setTimeout(r, 2000))]).finally(() => app.quit())
})

// A GPU process crash also leaves windows black: repaint them by reloading.
app.on('child-process-gone', (_e, d) => {
  if (d.type !== 'GPU' || appQuitting) return
  console.error('gpu gone:', d.reason)
  BrowserWindow.getAllWindows().forEach((w) => !w.isDestroyed() && w.webContents.reload())
})

app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
