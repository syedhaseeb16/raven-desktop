// Raven's own notification pop-ups: small always-on-top windows in the top-right corner of the screen, with the
// app icon, title and message preview. Used when the OS refuses system notifications (unsigned macOS builds), so
// you still see who wrote what from any app. No Node, no preload: the page reports clicks via its title.
import { BrowserWindow, nativeImage, screen } from 'electron'
import { join } from 'path'

const W = 360
const H = 84
const GAP = 8
const MAX = 4
const LIFETIME = 7000
const toasts: BrowserWindow[] = []
let icon = ''

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// The screen you're working on (where the pointer is), not always the primary one.
let area: Electron.Rectangle | null = null // set when a stack starts (screen can't be read before app 'ready')
function restack() {
  if (!area) return
  toasts.forEach((w, i) => { if (!w.isDestroyed()) w.setPosition(area!.x + area!.width - W - 12, area!.y + 12 + i * (H + GAP)) })
}

export function showToast(title: string, body: string, onClick: () => void) {
  icon ||= nativeImage.createFromPath(join(__dirname, '../../resources/icon.png')).resize({ width: 80, height: 80 }).toDataURL()
  while (toasts.length >= MAX) toasts.shift()?.destroy()
  if (!toasts.length || !area) area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea // a new stack follows the pointer
  const win = new BrowserWindow({
    width: W, height: H, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, focusable: false, show: false, hasShadow: false, alwaysOnTop: true, acceptFirstMouse: true,
    // macOS: a non-activating panel is the only kind of window that can float over other apps' full-screen spaces.
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  win.setAlwaysOnTop(true, 'screen-saver') // above everything, including other apps' always-on-top windows and full-screen apps
  // skipTransformProcessType: without it macOS briefly hides Raven's window and dock icon each time a pop-up appears.
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  toasts.push(win)
  restack()
  const close = () => {
    const i = toasts.indexOf(win)
    if (i >= 0) toasts.splice(i, 1)
    if (!win.isDestroyed()) win.destroy()
    restack()
  }
  let timer = setTimeout(close, LIFETIME)
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html, body { margin: 0; background: transparent; font: 13px -apple-system, 'Segoe UI', sans-serif; overflow: hidden; user-select: none; }
  .t { box-sizing: border-box; margin: 4px; height: ${H - 8}px; display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 14px;
       background: rgba(255,255,255,.97); color: #1d1c1d; box-shadow: 0 6px 20px rgba(0,0,0,.28); border: 1px solid rgba(0,0,0,.08); cursor: pointer; }
  img { width: 40px; height: 40px; border-radius: 10px; flex: none; }
  .m { min-width: 0; flex: 1; }
  .h { display: flex; gap: 6px; align-items: baseline; }
  .a { color: #6b6b6b; font-size: 11px; }
  b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
  p { margin: 2px 0 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; color: #333; line-height: 1.3; }
  .x { align-self: flex-start; color: #888; font-size: 12px; padding: 0 2px; }
  @media (prefers-color-scheme: dark) { .t { background: rgba(40,42,46,.97); color: #eee; border-color: rgba(255,255,255,.1) } p { color: #ccc } .a { color: #999 } }
</style>
<div class="t" id="t"><img src="${icon}" alt=""><div class="m"><div class="a">RAVEN</div><b>${esc(title)}</b><p>${esc(body)}</p></div><div class="x" id="x" title="Dismiss">✕</div></div>
<script>document.getElementById('t').onclick = (e) => { document.title = e.target.id === 'x' ? 'close' : 'open' }</script>`
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  win.once('ready-to-show', () => win.showInactive())
  win.webContents.on('page-title-updated', (e, title) => {
    e.preventDefault()
    if (title !== 'open' && title !== 'close') return
    if (title === 'open') onClick()
    close()
  })
  // Hovering keeps it up; it goes away a moment after you move off.
  win.webContents.on('before-mouse-event', () => { clearTimeout(timer); timer = setTimeout(close, LIFETIME) })
}
