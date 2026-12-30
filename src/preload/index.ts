import { contextBridge, ipcRenderer } from 'electron'

// The only surface the renderer gets. No network, no Node.
const api = {
  platform: process.platform,
  version: ipcRenderer.sendSync('app:version') as string,
  server: () => ipcRenderer.sendSync('server:get') as string, // workspace URL, '' until one is chosen
  serverTimeZone: () => ipcRenderer.sendSync('server:tz') as string, // '' until known
  setServer: (url: string) => ipcRenderer.invoke('server:set', url) as Promise<{ data?: string; error?: string }>,
  setTitlebar: (color: string, symbolColor: string) => ipcRenderer.send('app:titlebar', color, symbolColor),
  session: () => ipcRenderer.invoke('auth:session'),
  login: (usr: string, pwd: string, otp?: string, tmp_id?: string) => ipcRenderer.invoke('auth:login', usr, pwd, otp, tmp_id),
  logout: () => ipcRenderer.invoke('auth:logout'),
  view: (channelId: string | null, slot: 'main' | 'thread' = 'main') => ipcRenderer.send('socket:view', channelId, slot),
  typing: (channelId: string) => ipcRenderer.send('socket:typing', channelId),
  typingStopped: (channelId: string) => ipcRenderer.send('socket:typing-stopped', channelId),
  // progressId: realtime 'upload:progress' events { id, fraction } are sent while the file uploads.
  upload: async (file: File, attach?: { doctype: 'Raven User'; docname: string; fieldname: 'user_image' }, progressId?: string) =>
    ipcRenderer.invoke('file:upload', file.name, file.type, await file.arrayBuffer(), attach, progressId),
  loginItem: (open?: boolean) => ipcRenderer.invoke('app:login-item', open),
  notify: (id: string, title: string, body: string) => ipcRenderer.invoke('app:notify', id, title, body),
  notificationSettings: () => ipcRenderer.send('app:notification-settings'),
  download: (path: string) => ipcRenderer.send('file:download', path),
  // Notes: save an image file locally → its raven-note:// URL; copy one to the clipboard.
  noteImage: async (file: File) => ipcRenderer.invoke('note:image', file.type, await file.arrayBuffer()) as Promise<{ data?: string; error?: string }>,
  copyNoteImage: (url: string) => ipcRenderer.invoke('note:copy-image', url) as Promise<{ error?: string }>,
  ocrImage: (url: string, rect?: { x: number; y: number; width: number; height: number }) => ipcRenderer.invoke('image:ocr', url, rect) as Promise<{ data?: string; error?: string }>,
  focus: () => ipcRenderer.send('app:focus'),
  setBadge: (n: number) => ipcRenderer.send('app:badge', n),
  // Subscribe to realtime events; returns an unsubscribe function.
  on: (cb: (event: string, data: any) => void) => {
    const h = (_e: unknown, event: string, data: any) => cb(event, data)
    ipcRenderer.on('socket:event', h)
    return () => { ipcRenderer.removeListener('socket:event', h) }
  },
  call: (method: string, args?: Record<string, any>, verb?: 'GET' | 'POST') => ipcRenderer.invoke('api:call', method, args, verb)
}

contextBridge.exposeInMainWorld('raven', api)
export type RavenApi = typeof api
