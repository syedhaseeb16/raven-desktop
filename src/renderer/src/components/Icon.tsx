// Monochrome line icons (currentColor) for actions, so they never look like emoji reactions.
const PATHS: Record<string, string> = {
  reply: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v5',
  thread: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z M8 10h8 M8 14h5',
  forward: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0-6 6v5',
  clock: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  bookmark: 'M6 3h12v18l-6-4-6 4V3Z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  smilePlus: 'M21 12a9 9 0 1 1-6-8.5 M8 14s1.5 2 4 2 4-2 4-2 M9 9h.01 M15 9h.01 M19 2v6 M16 5h6',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  pin: 'M12 17v5 M9 3h6l-1 6 4 4H6l4-4-1-6Z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeOff: 'M3 3l18 18 M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2 M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.8-1.3 M9.9 9.9a3 3 0 0 0 4.2 4.2',
  unread: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  edit: 'M4 20h4L19 9l-4-4L4 16v4Z M13 7l4 4',
  trash: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Z M10 21h4',
  plus: 'M12 5v14M5 12h14',
  note: 'M6 3h9l4 4v14H6V3Z M14 3v5h5 M9 12h7 M9 16h5',
  folder: 'M3 6h6l2 2h10v11H3V6Z M12 11v5 M9.5 13.5h5',
  image: 'M4 5h16v14H4z M4 16l5-5 4 4 2-2 5 5 M15.5 9.5h.01'
}

export type IconName = keyof typeof PATHS
export default function Icon({ name, size = 18, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  )
}
