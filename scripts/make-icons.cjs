// One-off (run twice: once plain, once with --tray-only; one offscreen window per run is reliable): renders the app + tray icons with Electron (no image tooling needed). Run: npx electron scripts/make-icons.cjs (from the project root)
const { app, BrowserWindow } = require('electron')
const fs = require('fs')

const appSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#611f69"/><stop offset="1" stop-color="#3f0e40"/></linearGradient></defs>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#g)"/>
  <text x="512" y="700" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial" font-weight="800" font-size="560" fill="#fff">R</text>
</svg>`
// Tray: black glyph on transparent → macOS "template" image (auto light/dark).
const traySvg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 32 32">
  <mask id="m"><rect width="32" height="32" fill="#fff"/>
    <text x="16" y="20" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial" font-weight="800" font-size="15" fill="#000">R</text></mask>
  <path mask="url(#m)" d="M5 4h22a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H13l-7 6v-6H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" fill="#000"/>
</svg>`

async function render(svg, size, out) {
  const win = new BrowserWindow({ width: Math.max(size, 200), height: Math.max(size, 200), show: false, transparent: true, backgroundColor: '#00000000', frame: false, useContentSize: true,
    webPreferences: { offscreen: true } })
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
    `<html><body style="margin:0;background:transparent">${svg}</body></html>`))
  await new Promise((r) => setTimeout(r, 300))
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size })
  const png = img.resize({ width: size, height: size })
  console.log(out, 'corner alpha', cornerAlpha(png))
  fs.writeFileSync(out, png.toPNG())
  win.destroy()
  console.log('wrote', out)
  return png
}

// Alpha of the top-left pixel: 0 means the background really is transparent.
const cornerAlpha = (img) => img.toBitmap()[3]

app.whenReady().then(async () => {
  if (!process.argv.includes('--tray-only')) await render(appSvg, 1024, 'build/icon.png')
  // One window per run is reliable; derive 1x from 2x.
  const tray = await render(traySvg(32), 32, 'resources/trayTemplate@2x.png')
  fs.writeFileSync('resources/trayTemplate.png', tray.resize({ width: 16, height: 16, quality: 'best' }).toPNG())
  app.quit()
})
