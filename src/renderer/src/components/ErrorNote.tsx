import { useEffect, useState } from 'react'

// An error message that shows for 4 s, fades out (sb-flash in styles.css) and goes away. A new message shows afresh.
export default function ErrorNote({ text, className = 'sb-error' }: { text?: string | null; className?: string }) {
  return text ? <Note key={text} text={text} className={className} /> : null
}
function Note({ text, className }: { text: string; className: string }) {
  const [shown, setShown] = useState(true)
  useEffect(() => { const t = setTimeout(() => setShown(false), 4000); return () => clearTimeout(t) }, [])
  return shown ? <div className={`${className} sb-flash`} role="alert">{text}</div> : null
}
