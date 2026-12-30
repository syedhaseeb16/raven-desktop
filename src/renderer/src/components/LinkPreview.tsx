// Link preview cards. Raven fetches previews server-side (Raven Link Preview) and returns them next to messages.
export type Preview = {
  url: string
  title?: string
  description?: string
  image?: string
  site_name?: string
  image_width?: number
  image_height?: number
} | null

export function LinkPreviews({ links, previews, onHide }: { links?: string; previews: Record<string, Preview>; onHide?: () => void }) {
  const cards = [...new Set((links ?? '').split('\n').map((u) => u.trim()).filter(Boolean))] // the server can list a link twice
    .map((u) => [u, previews[u]] as const)
    .filter(([, p]) => p && (p.title || p.description))
    .slice(0, 2)
  if (!cards.length) return null
  return (
    <div className="previews">
      {cards.map(([url, p]) => {
        const wide = !!p!.image && (p!.image_width ?? 0) >= 2 * (p!.image_height ?? 1) // banner-shaped → big image below
        return (
          <div key={url} className={`preview ${wide ? 'wide' : ''}`}>
            <div className="preview-body">
              {p!.site_name && <div className="preview-site">{p!.site_name}</div>}
              {p!.title && <a className="preview-title" href={url} target="_blank" rel="noopener noreferrer">{p!.title}</a>}
              {p!.description && <div className="preview-desc">{p!.description}</div>}
            </div>
            {p!.image && /^https:\/\//.test(p!.image) && <img className="preview-img" src={p!.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} />}
          </div>
        )
      })}
      {onHide && <button className="preview-hide" title="Remove preview" aria-label="Remove link preview" onClick={onHide}>✕</button>}
    </div>
  )
}
