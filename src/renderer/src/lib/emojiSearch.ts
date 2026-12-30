// ":smi" in the composer → matching emoji, from the emoji-mart data the picker already bundles.
import data from '@emoji-mart/data'

type E = { id: string; name: string; keywords: string[]; skins: { native: string }[] }
const { emojis, aliases } = data as { emojis: Record<string, E>; aliases: Record<string, string> }
// Every name an emoji answers to: its id plus aliases (thumbsup → +1).
const names = new Map<string, string[]>(Object.keys(emojis).map((id) => [id, [id]]))
for (const [alias, id] of Object.entries(aliases)) names.get(id)?.push(alias)

// Shown on a bare ":" before you type a name.
const POPULAR = ['+1', 'joy', 'heart', 'pray', 'white_check_mark', 'eyes', 'fire', 'tada', 'smile', 'sweat_smile', 'thinking_face', 'clap']

export function searchEmoji(q: string, limit = 8): { id: string; native: string }[] {
  q = q.toLowerCase()
  if (!q) return POPULAR.filter((id) => emojis[id]).map((id) => ({ id, native: emojis[id].skins[0].native }))
  const rank = (e: E) => {
    const ns = names.get(e.id)!
    return ns.some((n) => n.startsWith(q)) ? 0 : ns.some((n) => n.includes(q)) ? 1 : e.name.toLowerCase().includes(q) || e.keywords.some((k) => k.startsWith(q)) ? 2 : 3
  }
  return Object.values(emojis).map((e) => [rank(e), e] as const).filter(([r]) => r < 3)
    .sort((a, b) => a[0] - b[0] || a[1].id.length - b[1].id.length)
    .slice(0, limit).map(([, e]) => ({ id: names.get(e.id)!.find((n) => n.startsWith(q)) ?? e.id, native: e.skins[0].native }))
}
