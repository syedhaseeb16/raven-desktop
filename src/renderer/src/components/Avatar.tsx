import { useState } from 'react'
import { fileUrl } from '../lib/api'

// status: the user's custom_status; leave sync sets it to '🌴 …', which shows a palm badge on the photo.
export default function Avatar({ name, image, size = 20, status }: { name?: string; image?: string | null; size?: number; status?: string }) {
  const pic = <Pic name={name} image={image} size={size} />
  if (!status?.startsWith('🌴')) return pic
  return <span className="avatar-leave" title={status}>{pic}<span className="leave-badge" aria-label="On leave"><LeaveIcon size={Math.max(12, size * 0.55)} /></span></span>
}

// Same person, same colour, everywhere: hue from a hash of the name.
const tint = (name = '?') => {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `hsl(${h % 360} 55% 42%)`
}

function Pic({ name, image, size }: { name?: string; image?: string | null; size: number }) {
  const src = fileUrl(image)
  const [broken, setBroken] = useState<string | undefined>() // the src that failed; a new photo gets a fresh try
  const style = { width: size, height: size, fontSize: size * 0.45 }
  if (src && broken !== src) return <img className="avatar" style={style} src={src} alt="" onError={() => setBroken(src)} />
  return <span className="avatar initials" style={{ ...style, background: tint(name) }} aria-hidden>{(name || '?').trim()[0]?.toUpperCase()}</span>
}

// On leave: a person resting under a palm tree.
export function LeaveIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="leave-icon">
      <ellipse cx="12" cy="21.5" rx="11" ry="2.5" fill="#f2d38b" />
      <path d="M8 21 C8.5 16 8 11 9.5 6.5" stroke="#8b5a2b" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M9.5 6.5 C6 4.5 3 6 1.5 8.5 C4.5 6.8 7 7 9.5 6.5Z M9.5 6.5 C9 3 11 1.5 14 1 C12 3 10.5 4.5 9.5 6.5Z M9.5 6.5 C13 4.5 16.5 5 18.5 7.5 C15.5 6.5 12.5 6.5 9.5 6.5Z M9.5 6.5 C7 7.5 5.5 10 5.5 12.5 C7 10 8 8.5 9.5 6.5Z" fill="#2e9d3a" />
      <circle cx="14" cy="13" r="1.9" fill="#e0a074" />
      <path d="M13.6 15 L12.4 19.4 L17 19.4 L18 21.5" stroke="#3b6fd8" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
