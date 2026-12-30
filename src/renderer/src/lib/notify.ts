// Notifications: our own chime (works even when the OS blocks notifications), an OS notification from the main
// process, and an in-app banner when the OS refuses (e.g. unsigned builds macOS hasn't allowed yet).
import { getPrefs } from './prefs'
import defaultSound from '../assets/default.mp3?inline' // bundled as a data URL so it plays in the packaged app too

export type Banner = { id: string; title: string; body: string; onClick: () => void }
const clicks = new Map<string, () => void>()
window.raven.on((event, id) => {
  if (event === 'notification:click') { clicks.get(id)?.(); clicks.delete(id) }
})

let ctx: AudioContext | null = null
// [frequency Hz, start s, length s] notes per tone, synthesised so they work offline and need no files.
type Note = [number, number, number]
// noise: [start s, length s, band-pass Hz] bursts of filtered noise (the "brush" / "tap" texture).
export const TONES: Record<string, { label: string; wave: OscillatorType; notes: Note[]; noise?: Note[] }> = {
  knockbrush: { label: 'Knock brush', wave: 'sine', notes: [[310, 0, 0.09], [620, 0, 0.05], [330, 0.11, 0.12], [660, 0.11, 0.06]], noise: [[0, 0.03, 2200], [0.11, 0.03, 2200], [0.16, 0.22, 5200]] },
  chime: { label: 'Chime', wave: 'sine', notes: [[880, 0, 0.25], [1320, 0.11, 0.3]] },
  ding: { label: 'Ding', wave: 'sine', notes: [[1568, 0, 0.6]] },
  pop: { label: 'Pop', wave: 'triangle', notes: [[660, 0, 0.08], [990, 0.05, 0.1]] },
  knock: { label: 'Knock knock', wave: 'square', notes: [[180, 0, 0.06], [180, 0.14, 0.06]] },
  bell: { label: 'Bell', wave: 'sine', notes: [[1046, 0, 0.9], [1568, 0, 0.6], [2093, 0, 0.4]] },
  marimba: { label: 'Marimba', wave: 'sine', notes: [[523, 0, 0.18], [659, 0.1, 0.18], [784, 0.2, 0.3]] },
  swoosh: { label: 'Swoosh', wave: 'sawtooth', notes: [[300, 0, 0.18], [600, 0.06, 0.16]] }
}

export const DEFAULT_TONE_LABEL = 'Raven default'
export function playTone(tone = getPrefs().tone, customSound = getPrefs().customSound) {
  if (tone === 'none') return
  if (tone === 'default') return void new Audio(defaultSound).play().catch(() => {})
  if (tone === 'custom') {
    if (customSound) void new Audio(customSound).play().catch(() => {})
    return
  }
  const t0 = TONES[tone] ?? TONES.chime
  ctx ??= new AudioContext()
  const now = ctx.currentTime
  for (const [freq, at, len] of t0.notes) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = t0.wave
    osc.frequency.value = freq
    const peak = t0.wave === 'sine' ? 0.25 : 0.08 // harsher waves sound louder
    gain.gain.setValueAtTime(0.0001, now + at)
    gain.gain.exponentialRampToValueAtTime(peak, now + at + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + len)
    osc.connect(gain).connect(ctx.destination)
    osc.start(now + at)
    osc.stop(now + at + len + 0.02)
  }
  for (const [at, len, freq] of t0.noise ?? []) { // short filtered white-noise burst
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
    const src = ctx.createBufferSource()
    src.buffer = buf
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = freq
    band.Q.value = 1.2
    const gain = ctx.createGain()
    gain.gain.value = 0.35
    src.connect(band).connect(gain).connect(ctx.destination)
    src.start(now + at)
  }
}

// Returns '' when the OS showed it, otherwise the reason (and an in-app banner was shown instead).
export async function showNotification(title: string, body: string, onClick: () => void, sound = true) {
  const prefs = getPrefs()
  if (sound && prefs.sound) playTone(prefs.tone, prefs.customSound)
  const id = crypto.randomUUID()
  clicks.set(id, onClick)
  const r = await window.raven.notify(id, title, body)
  const err: string = r?.error || r?.data || ''
  if (err && !err.startsWith('toast')) { // 'toast': main showed Raven's own pop-up; clicks still come back
    clicks.delete(id)
    window.dispatchEvent(new CustomEvent<Banner>('raven:banner', { detail: { id, title, body, onClick } }))
  }
  return err
}
