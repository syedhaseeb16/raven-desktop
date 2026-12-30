// App settings saved on this computer (theme, notifications, reactions…), and applying the theme.

export type Custom = { rail: string; sb: string; accent: string; dark: boolean }
export type Prefs = { theme: string; sound: boolean; preview: boolean; custom: Custom; quick: [string, string][]; tone: string; customSound?: string; customSoundName?: string; blurAll?: boolean; blurNames?: boolean; tonePicked?: boolean; chatStyle?: 'simple' | 'bubbles'; cheats?: boolean; mutedSilent?: boolean; ringAgain?: number } // ringAgain: seconds between repeat rings while a new message is unread, 0 = off // quick: [emoji, name] hover reactions
const KEY = 'raven:prefs'
export const DEFAULT_QUICK: [string, string][] = [['👍', '+1'], ['✅', 'white_check_mark'], ['👀', 'eyes'], ['😂', 'joy'], ['❤️', 'heart'], ['🙏', 'pray']]
export const DEFAULTS: Prefs = { theme: 'aubergine', sound: true, preview: true, custom: { rail: '#5cb83a', sb: '#7ed957', accent: '#2e7d32', dark: false }, quick: DEFAULT_QUICK, tone: 'default', mutedSilent: true, ringAgain: 30 }

// [id, label, rail, sidebar, accent, dark]
// Presets: [id, label, rail, sidebar, accent (selected row / buttons), dark message area]. Aubergine is the
// stylesheet default; the rest, and Custom, are applied as CSS variables by applyTheme.
export const THEMES: [string, string, string, string, string, boolean][] = [
  ['aubergine', 'Aubergine', '#3f0e40', '#4a154b', '#1164a3', false],
  ['sarmaaya', 'Sarmaaya', '#5cb83a', '#7ed957', '#035470', true], // green top bar + sidebar, #002b36 chat, deep teal accents (styles.css)
  ['hoth', 'Hoth (light)', '#e8e8ec', '#f8f8fa', '#1164a3', false],
  ['ocean', 'Ocean', '#0b2c46', '#0e3a5c', '#2a7ab8', false],
  ['forest', 'Forest', '#183d2b', '#1f4d36', '#2e8b57', false],
  ['sunset', 'Sunset', '#5a1d12', '#7a2a18', '#d9622b', false],
  ['solarized-light', 'Solarized Light', '#eee8d5', '#fdf6e3', '#268bd2', false],
  ['midnight', 'Midnight', '#121016', '#19171d', '#1164a3', true],
  ['github-dark', 'GitHub Dark', '#010409', '#0d1117', '#1f6feb', true],
  ['dracula', 'Dracula', '#191a21', '#282a36', '#8b5cf6', true],
  ['nord', 'Nord', '#2e3440', '#3b4252', '#5e81ac', true],
  ['one-dark', 'One Dark', '#21252b', '#282c34', '#3b82f6', true],
  ['monokai', 'Monokai', '#1e1f1c', '#272822', '#a6339b', true],
  ['solarized-dark', 'Solarized Dark', '#00212b', '#002b36', '#268bd2', true],
  ['catppuccin', 'Catppuccin Mocha', '#11111b', '#1e1e2e', '#8839ef', true],
  ['gruvbox', 'Gruvbox', '#1d2021', '#282828', '#b57614', true],
  ['graphite', 'Graphite', '#1f2124', '#2c2f33', '#5865f2', false]
]
const preset = (id: string) => THEMES.find((t) => t[0] === id)

export function getPrefs(): Prefs {
  try {
    const p: Prefs = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
    if (p.theme === 'lime') p.theme = 'sarmaaya' // Lime was renamed to Sarmaaya
    if (!p.tonePicked) p.tone = 'default' // the bundled sound is the default unless a tone was picked on purpose
    return p
  } catch { return DEFAULTS }
}
export const isDark = (p = getPrefs()) => p.theme === 'custom' ? p.custom.dark : !!preset(p.theme)?.[5]

// Relative luminance 0..1 of a #rrggbb colour, to pick readable text on any sidebar colour.
export function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const THEME_VARS = ['--rail', '--sb', '--sb-active', '--sb-text', '--sb-strong', '--primary', '--primary-hover', '--aubergine']

export function applyTheme(p = getPrefs()) {
  const root = document.documentElement
  THEME_VARS.forEach((v) => root.style.removeProperty(v))
  const t = preset(p.theme)
  const c = p.theme === 'custom' ? p.custom : t && t[0] !== 'aubergine' ? { rail: t[2], sb: t[3], accent: t[4], dark: t[5] } : null
  root.dataset.theme = p.theme
  root.dataset.chat = p.chatStyle ?? 'simple'
  root.dataset.mode = (c ? c.dark : false) ? 'dark' : 'light'
  if (c) {
    const light = luminance(c.sb) > 0.45
    const vars: Record<string, string> = {
      '--rail': c.rail, '--sb': c.sb, '--sb-active': c.accent, '--aubergine': c.sb, '--primary': c.accent, '--primary-hover': c.accent,
      '--sb-text': light ? 'rgba(0,0,0,.72)' : 'rgba(255,255,255,.78)', '--sb-strong': light ? '#111111' : '#ffffff'
    }
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  }
  // Windows/Linux draw the window buttons over our title bar: give them the rail colour.
  const rail = getComputedStyle(root).getPropertyValue('--rail').trim()
  if (/^#[0-9a-f]{6}$/i.test(rail)) window.raven.setTitlebar(rail, luminance(rail) > 0.45 ? '#000000' : '#ffffff')
}

export function savePrefs(patch: Partial<Prefs>) {
  const next = { ...getPrefs(), ...patch }
  localStorage.setItem(KEY, JSON.stringify(next))
  applyTheme(next)
  window.dispatchEvent(new Event('raven:prefs')) // open chats pick up changes (e.g. quick reactions)
  return next
}
