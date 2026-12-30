// Message effects: a message containing e.g. "!!birthday Ali" plays a short animation for everyone looking at it.
// Effects are visual only and undo themselves; none of them touch messages, drafts or the window itself.
// Each code gets a motion that fits it (sun rises, chai steams, hands high-five…), built from the helpers below.

type Play = (arg: string) => void
// code → [emoji shown in the chat, what it does, the animation]. One line per code: add more here.
const EFFECTS: Record<string, [icon: string, what: string, play: Play]> = {
  // Celebrations
  birthday: ['🎂', 'Birthday card with balloons floating up (add a name: !!birthday Ali)', (a) => { card('🎂', 'Happy Birthday!', nameOf(a)); float(['🎈', '🎈', '🎁', '🥳'], 40) }],
  bravo: ['👏', 'A giant clap, clap, clap', () => { pop('👏', 'clap'); twinkle(['✨', '🌟'], 14) }],
  congrats: ['🏆', 'Trophy rises with fireworks', () => { pop('🏆', 'rise'); burst(['🎉', '🎊', '✨'], 3) }],
  party: ['🎉', 'Confetti poppers burst', () => burst(['🎉', '🎊', '✨', '🥳'], 5)],
  anniversary: ['🥂', 'Two glasses clink: cheers!', () => meet('🥂', '🥂', '✨')],
  promotion: ['📈', 'The chart shoots up to the top', () => { cross('📈', 'up'); twinkle(['⭐', '💼'], 10) }],
  newyear: ['🎆', 'Fireworks across the sky', () => burst(['🎆', '🎇', '✨', '💥'], 7)],
  // Team life
  welcome: ['👋', 'A big friendly wave with confetti', () => { pop('👋', 'wave'); burst(['🎉', '✨'], 2) }],
  farewell: ['🥲', 'Waves goodbye and flies away', () => { pop('👋', 'leave'); float(['💐', '💛'], 16) }],
  thanks: ['🙏', 'Folded hands with hearts rising', () => { pop('🙏', 'pulse'); float(['❤️', '💖'], 24) }],
  hug: ['🤗', 'A warm hug that grows, hearts around', () => { pop('🤗', 'hug'); twinkle(['💛', '💖'], 12) }],
  highfive: ['🙌', 'Two hands slap together: 💥', () => meet('🤚', '✋', '💥')],
  teamwork: ['🤝', 'Hands come together from both sides', () => meet('🫱', '🫲', '🤝')],
  idea: ['💡', 'A lightbulb switches on and glows', () => { pop('💡', 'glow'); twinkle(['✨'], 10) }],
  meeting: ['📅', 'Alarm clock rings for the meeting', () => pop('⏰', 'ring')],
  // Food & time of day
  gm: ['☀️', 'The sun rises: good morning', () => { rise('☀️', 'sun'); float(['🐦', '🌻'], 6) }],
  gn: ['🌙', 'The moon rises and stars twinkle', () => { rise('🌙', 'moon'); twinkle(['⭐', '✨'], 20) }],
  lunch: ['🍽️', 'Food drops onto the table', () => pile(['🍕', '🍔', '🌮', '🍜', '🍟', '🥪'], 18)],
  chai: ['☕', 'A cup of chai steams', () => steam('☕')],
  coffee: ['☕', 'Hot coffee steams', () => steam('☕')],
  biryani: ['🍛', 'A plate of biryani lands, steaming', () => steam('🍛')],
  pizza: ['🍕', 'Pizza slices pile up', () => pile(['🍕'], 16)],
  icecream: ['🍦', 'Ice cream cones pile up', () => pile(['🍦', '🍨', '🍧'], 14)],
  sleepy: ['😴', 'Sleepy face with Zzz floating', () => { pop('😴', 'nod'); float(['💤'], 10, true) }],
  // Week
  monday: ['😩', 'Monday mood: the face droops', () => pop('😩', 'droop')],
  friday: ['🕺', 'Friday dance party', () => { dance(['🕺', '💃', '🕺']); twinkle(['🎶', '✨'], 12) }],
  weekend: ['🏖️', 'Sunglasses drop on: weekend!', () => { pop('😎', 'drop'); float(['🌴', '🍹'], 10) }],
  holiday: ['🌴', 'A plane flies off on holiday', () => cross('✈️', 'right')],
  salary: ['💰', 'Money rains down', () => fall(['💵', '💸', '💰'], 50)],
  // Dev life
  deploy: ['🚀', 'Deployment: the package flies from Dev to Live, lands, Done ✅', () => ship()],
  shipit: ['✈️', 'Ship it: same deployment flight, Dev → Live, Done ✅', () => ship()],
  bug: ['🐛', 'Bugs crawl across the screen', () => crawl(['🐛', '🐞', '🪲', '🐜'], 10)],
  fixed: ['✅', 'Hammer taps, then a big ✅', () => { pop('🛠️', 'tap'); setTimeout(() => pop('✅', 'pulse'), 900) }],
  // Reactions
  love: ['❤️', 'Hearts float up', () => float(['❤️', '💖', '💕', '😍'], 40)],
  lol: ['😂', 'Laughing faces roll across', () => crawl(['😂', '🤣', '😹'], 8, true)],
  wow: ['🤯', 'Mind blown: it explodes', () => { pop('🤯', 'shake'); burst(['💥', '✨'], 2) }],
  fire: ['🔥', 'Flames rise along the bottom', () => flames()],
  star: ['⭐', 'Stars twinkle all over', () => twinkle(['⭐', '🌟', '✨', '💫'], 30)],
  cool: ['😎', 'Sunglasses drop in: deal with it', () => pop('😎', 'drop')],
  facepalm: ['🤦', 'Facepalm', () => pop('🤦', 'shake')],
  oops: ['🙈', 'Oops, hide the eyes', () => pop('🙈', 'peek')],
  gg: ['🎮', 'Good game: the controller spins', () => { pop('🎮', 'spin'); twinkle(['🏆', '👾'], 8) }],
  luck: ['🍀', 'Lucky clover spins with sparkles', () => { pop('🍀', 'spin'); twinkle(['✨', '🤞'], 12) }],
  getwell: ['💐', 'Flowers float up', () => float(['💐', '🌷', '💛'], 24)],
  // Occasions
  eid: ['🌙', 'Crescent moon rises, lanterns and stars', () => { rise('🌙', 'moon'); twinkle(['⭐', '✨', '🏮'], 18) }],
  ramadan: ['🕌', 'Moon over the mosque, stars twinkle', () => { rise('🌙', 'moon'); pop('🕌', 'rise'); twinkle(['⭐', '✨'], 14) }],
  pakistan: ['🇵🇰', 'The flag waves, green and white rise', () => { pop('🇵🇰', 'flag'); float(['💚', '🤍'], 24) }],
  cricket: ['🏏', 'Bat swings, ball flies out: SIX!', () => cricket()],
  bowled: ['🦆', 'Clean bowled on zero: stumps fly, 0️⃣, a duck waddles off', () => bowled()],
  snow: ['❄️', 'Gentle snowfall', () => fall(['❄️', '❄️', '☃️'], 45, true)],
  rainbow: ['🌈', 'A rainbow arcs across the sky', () => { rainbow(); twinkle(['☁️'], 4) }],
  // Specials
  rain: ['🌧️', 'Rain of any emoji (add one: !!rain 🍕)', (a) => fall([a && !/^[a-z0-9]/i.test(a) ? a.split(/\s/)[0] : '🎉'], 55)],
  catmouse: ['🐱', 'Cat chases mouse, then they dance together 🎶', () => catMouse()],
  snap: ['🫰', 'Thanos snap: half the app turns to dust, then comes back', () => snap()]
}

export const CHEATS: [code: string, what: string][] = Object.entries(EFFECTS).map(([c, [icon, what]]) => [c, `${icon} ${what}`])

// The code, then optional text on the same line (a name, or an emoji for !!rain).
const CODE = new RegExp(`!!(${CHEATS.map(([c]) => c).join('|')})\\b[ \\t]*([^\\n]{0,40})`, 'i')
const played = new Set<string>()
// Read the setting straight from storage: importing Prefs here would make a loop (Prefs → keys → cheats).
const cheatsOff = () => { try { return JSON.parse(localStorage.getItem('raven:prefs') ?? '{}').cheats === false } catch { return false } }

// In the chat the code shows as its emoji ("!!bravo" → 👏), not as text.
const CODES = new RegExp(`!!(${CHEATS.map(([c]) => c).join('|')})\\b`, 'gi')
export const cheatToEmoji = (text: string) => text.replace(CODES, (_, c: string) => EFFECTS[c.toLowerCase()][0])

// Returns the code found in a message's plain text, if any.
export const findCheat = (text: string) => text.match(CODE)

export function playCheat(id: string, text: string) {
  const m = findCheat(text)
  if (!m || played.has(id) || cheatsOff()) return
  played.add(id)
  const code = m[1].toLowerCase()
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void (code === 'birthday' && card('🎂', 'Happy Birthday!', nameOf(m[2]))) // motion turned down
  EFFECTS[code][2](m[2].trim())
}

/* ---------- Building blocks. All text goes in via textContent: names come from other people's messages. ---------- */

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const nameOf = (arg: string) => arg.trim().replace(/^@/, '').slice(0, 30)

function layer(cls: string, ms: number) {
  const el = document.createElement('div')
  el.className = `cheat-layer ${cls}`
  el.setAttribute('aria-hidden', 'true')
  document.body.appendChild(el)
  setTimeout(() => el.remove(), ms)
  return el
}

// One emoji in a layer, with CSS variables for its own path.
function put(parent: HTMLElement, text: string, cls: string, vars: Record<string, string | number> = {}) {
  const s = document.createElement('span')
  s.className = cls
  s.textContent = text
  for (const [k, v] of Object.entries(vars)) s.style.setProperty(k, String(v))
  parent.appendChild(s)
  return s
}

// Falls from the top (snow sways gently).
function fall(chars: string[], n: number, gentle = false) {
  const el = layer('cheat-fall', 6000)
  for (let i = 0; i < n; i++) put(el, chars[i % chars.length], gentle ? 'fx-snow' : 'fx-fall', { '--x': `${rnd(0, 100)}%`, '--s': `${rnd(18, 38)}px`, '--d': `${rnd(2, 3.6)}s`, '--w': `${rnd(0, 1.8)}s` })
}

// Floats up from the bottom, swaying (balloons, hearts, Zzz).
function float(chars: string[], n: number, small = false) {
  const el = layer('cheat-fall', 6000)
  for (let i = 0; i < n; i++) put(el, chars[i % chars.length], 'fx-float', { '--x': `${rnd(small ? 40 : 0, small ? 60 : 100)}%`, '--s': `${rnd(small ? 18 : 24, small ? 30 : 44)}px`, '--d': `${rnd(2.6, 4)}s`, '--w': `${rnd(0, 1.6)}s` })
}

// Fireworks: n bursts at random spots, particles fly out in a circle.
function burst(chars: string[], n: number) {
  const el = layer('cheat-fall', 4000)
  for (let b = 0; b < n; b++) {
    const x = rnd(15, 85), y = rnd(15, 60), w = rnd(0, 1.6)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, r = rnd(90, 170)
      put(el, chars[i % chars.length], 'fx-burst', { '--x': `${x}%`, '--y': `${y}%`, '--dx': `${Math.cos(a) * r}px`, '--dy': `${Math.sin(a) * r}px`, '--w': `${w}s`, '--s': `${rnd(18, 30)}px` })
    }
  }
}

// Things drop and land in a pile at the bottom, bounce, then fade.
function pile(chars: string[], n: number) {
  const el = layer('cheat-fall', 5000)
  for (let i = 0; i < n; i++) put(el, chars[i % chars.length], 'fx-pile', { '--x': `${rnd(5, 92)}%`, '--b': `${rnd(0, 40)}px`, '--s': `${rnd(34, 52)}px`, '--w': `${rnd(0, 1.2)}s` })
}

// Stars and sparkles twinkle in place.
function twinkle(chars: string[], n: number) {
  const el = layer('cheat-fall', 4500)
  for (let i = 0; i < n; i++) put(el, chars[i % chars.length], 'fx-twinkle', { '--x': `${rnd(3, 95)}%`, '--y': `${rnd(5, 80)}%`, '--s': `${rnd(16, 32)}px`, '--w': `${rnd(0, 2)}s` })
}

// One big emoji in the middle with its own move: clap, wave, glow, drop, droop, spin, ring…
function pop(text: string, move: string) {
  put(layer('cheat-center', 4200), text, `fx-pop fx-${move}`)
}

// Two emoji slide in from both sides, meet in the middle, then the impact emoji pops.
function meet(left: string, right: string, impact: string) {
  const el = layer('cheat-center', 3600)
  put(el, left, 'fx-meet from-left')
  put(el, right, 'fx-meet from-right')
  put(el, impact, 'fx-impact')
}

// Sun or moon rises from the bottom with a glow.
function rise(text: string, kind: 'sun' | 'moon') {
  put(layer(`cheat-sky ${kind}`, 4800), text, 'fx-rise')
}

// A cup / plate at the bottom with steam curling up.
function steam(text: string) {
  const el = layer('cheat-center', 4600)
  put(el, text, 'fx-cup')
  for (let i = 0; i < 6; i++) put(el, '💨', 'fx-steam', { '--x': `${rnd(-30, 30)}px`, '--w': `${0.6 + i * 0.35}s` })
}

// Crawls along the bottom (bugs), or rolls (laughing faces).
function crawl(chars: string[], n: number, roll = false) {
  const el = layer('cheat-fall', 6000)
  for (let i = 0; i < n; i++) put(el, chars[i % chars.length], roll ? 'fx-roll' : 'fx-crawl', { '--y': `${rnd(10, 85)}%`, '--s': `${rnd(26, 40)}px`, '--d': `${rnd(3, 5)}s`, '--w': `${rnd(0, 1.6)}s`, '--dir': Math.random() < 0.5 ? 1 : -1 })
}

// Crosses the screen once (plane to the right, chart shooting up).
function cross(text: string, dir: 'right' | 'up') {
  put(layer('cheat-fall', 3600), text, `fx-cross ${dir}`)
}

// A row of flickering flames along the bottom edge.
function flames(ms = 4200) {
  const el = layer('cheat-fall', ms)
  for (let i = 0; i < 16; i++) put(el, '🔥', 'fx-flame', { '--x': `${i * 6.4}%`, '--s': `${rnd(40, 64)}px`, '--w': `${rnd(0, 0.5)}s` })
}

// Dancers bounce side by side in the middle.
function dance(chars: string[]) {
  const el = layer('cheat-center row', 4400)
  chars.forEach((c, i) => put(el, c, 'fx-dance', { '--w': `${i * 0.15}s` }))
}

function rainbow() {
  layer('cheat-rainbow', 4500)
}

function cricket() {
  const el = layer('cheat-fall', 4200)
  put(el, '🏏', 'fx-bat')
  put(el, '🏐', 'fx-ball')
  put(el, '6️⃣', 'fx-six')
}

// Ball rolls in, stumps and bails fly, a big 0, then the duck walks off.
function bowled() {
  const el = layer('cheat-fall', 5200)
  put(el, '', 'fx-stumps')
  put(el, '🔴', 'fx-bowl')
  put(el, '0️⃣', 'fx-zero')
  put(el, '🦆', 'fx-duck')
}

// Big greeting card in the middle of the screen (birthday only).
function card(icon: string, title: string, name = '') {
  const el = layer('cheat-card-wrap', 4200)
  const c = document.createElement('div')
  c.className = 'cheat-card'
  put(c, icon, 'cheat-card-icon')
  put(c, title, 'cheat-card-title')
  if (name) put(c, name, 'cheat-card-name')
  el.append(c)
}

// Deployment: 📦 on a plane from Dev (left) to Live (right), lands, then "Done".
function ship() {
  const el = layer('cheat-ship', 5200)
  const plane = put(el, '', 'cheat-plane')
  put(plane, '✈️', 'cheat-plane-icon')
  put(plane, '📦', 'cheat-plane-box')
  put(el, '💻 Dev', 'cheat-place from')
  put(el, '🌐 Live', 'cheat-place to')
  put(el, '✅ Done! Deployed to Live', 'cheat-done')
  setTimeout(() => burst(['🎉', '✨'], 1), 3000)
}

function catMouse() {
  const el = layer('cheat-catmouse', 6200)
  put(el, '🐭', 'cm mouse')
  put(el, '🐱', 'cm cat')
  put(el, '🎶', 'cm notes')
}

function snap() {
  const els = [...document.querySelectorAll<HTMLElement>('.sidebar .row-wrap, .msgs .msg, .ch-head')].filter(() => Math.random() < 0.5)
  els.forEach((el) => { el.style.animationDelay = `${Math.random() * 1.2}s`; el.classList.add('cheat-dust') })
  setTimeout(() => els.forEach((el) => { el.classList.remove('cheat-dust'); el.style.animationDelay = '' }), 4500)
}

/* ---------- Flash message ---------- */
// "#HELP#ME[text]" in a message: the text pops up on the receiver's screen and the code is hidden from the chat
// (the sender sees a small "⚡ Flash" marker instead). Live messages only, once per message id.
const FLASH = /#HELP#ME\[([^\]\n]{1,200})\]/i
const FLASH_ALL = /#HELP#ME\[([^\]\n]{0,200})\]/gi
export const findFlash = (text: string) => FLASH.exec(text)?.[1].trim() || null
export const stripFlash = (s: string) => s.replace(FLASH_ALL, '')
// In the chat (sanitised HTML): hidden for everyone, a small marker for the sender.
export const flashHtml = (html: string, mine: boolean) =>
  mine ? html.replace(FLASH_ALL, (_, t: string) => `<span class="flash-sent">⚡ Flash: ${t}</span>`) : stripFlash(html)
// A message that is only a flash code: hidden from the chat for receivers.
export const flashOnly = (html: string) => /#HELP#ME\[/i.test(html) && !stripFlash(html).replace(/<[^>]*>|&nbsp;/g, '').trim()

const flashed = new Set<string>()
let waiting: string[] = [] // arrived while Raven was in the background: shown when you come back
export function playFlash(id: string, text: string) {
  const f = findFlash(text)
  if (!f || flashed.has(id)) return
  flashed.add(id)
  if (document.visibilityState !== 'visible' || !document.hasFocus()) { waiting.push(f); return }
  showFlash(f)
}
if (typeof window !== 'undefined') window.addEventListener('focus', () => { const w = waiting; waiting = []; w.forEach((t, i) => setTimeout(() => showFlash(t), i * 600)) })

// Words in the flash pick a 5-second prank instead of the text popup: bee, spider, fire.
export const flashPrank = (text: string) => /\bbees?\b/i.test(text) ? 'bee' : /\bspiders?\b/i.test(text) ? 'spider' : /\bfire\b/i.test(text) ? 'fire' : null
function showFlash(text: string) {
  const prank = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : flashPrank(text)
  if (prank === 'bee') bees()
  else if (prank === 'spider') spider()
  else if (prank === 'fire') flames(5200)
  else flash(text)
}

// Bees buzz around the screen on random zigzag paths for 5 s, facing the way they fly.
function bees(n = 2) {
  const el = layer('cheat-fall', 5200)
  const W = innerWidth, H = innerHeight
  for (let b = 0; b < n; b++) {
    const s = document.createElement('span')
    s.className = 'fx-bee'
    s.textContent = '🐝'
    el.append(s)
    let x = rnd(0, 1) < 0.5 ? -60 : W + 20, y = rnd(H * 0.1, H * 0.8)
    const frames: Keyframe[] = []
    for (let i = 0; i <= 10; i++) {
      const nx = i === 10 ? (x < W / 2 ? W + 40 : -80) : rnd(W * 0.05, W * 0.9), ny = rnd(H * 0.08, H * 0.85)
      frames.push({ transform: `translate(${x}px, ${y}px) scaleX(${nx > x ? -1 : 1})` }) // the emoji faces left
      x = nx; y = ny
    }
    s.animate(frames, { duration: 5000, delay: b * 250, easing: 'ease-in-out', fill: 'both' })
  }
}

// A spider drops from the top on its thread, dangles, then climbs back up (5 s).
function spider() {
  const el = layer('cheat-fall', 5200)
  const x = rnd(20, 75), drop = rnd(30, 55)
  const thread = document.createElement('div')
  thread.className = 'fx-thread'
  thread.style.left = `${x}%`
  const s = document.createElement('span')
  s.className = 'fx-spider'
  s.textContent = '🕷️'
  s.style.left = `${x}%`
  el.append(thread, s)
  const k = [0, 0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 1]
  const y = [-8, drop, drop - 4, drop + 2, drop - 3, drop + 1, drop, -8]
  const opts = { duration: 5000, easing: 'ease-in-out', fill: 'both' as const }
  thread.animate(k.map((o, i) => ({ offset: o, height: `${Math.max(0, y[i] + 2)}vh` })), opts)
  s.animate(k.map((o, i) => ({ offset: o, transform: `translate(-50%, ${y[i]}vh) rotate(${i % 2 ? 8 : -8}deg)` })), opts)
}

function flash(text: string) {
  const el = document.createElement('div')
  el.className = 'flash-msg-wrap'
  el.setAttribute('role', 'alert')
  const card = document.createElement('div')
  card.className = 'flash-msg'
  const icon = document.createElement('div')
  icon.className = 'flash-msg-icon'
  icon.textContent = '⚡'
  const body = document.createElement('div')
  body.className = 'flash-msg-text'
  body.textContent = text // other people's text: never as HTML
  const hint = document.createElement('div')
  hint.className = 'flash-msg-hint'
  hint.textContent = 'Click to close'
  card.append(icon, body, hint)
  el.append(card)
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300) }
  el.addEventListener('click', close)
  document.body.appendChild(el)
  setTimeout(close, 6000)
}
