// Raven's message_reactions JSON: { [key]: { reaction, users, count, is_custom?, emoji_name? } }.
export type Reaction = { reaction: string; users: string[]; count: number; is_custom?: boolean; emoji_name?: string }

// Your reaction applied locally right away (the server's message_reacted event then confirms or corrects it).
// Same toggle as the server: reacting again with the same emoji removes yours.
export function toggleReaction(json: string | undefined, emoji: string, me: string, emojiName?: string, isCustom = false): string {
  let all: Record<string, Reaction> = {}
  try { all = JSON.parse(json || '{}') ?? {} } catch {}
  const key = Object.keys(all).find((k) => all[k].reaction === emoji) ?? emoji
  const r = all[key] ?? { reaction: emoji, users: [], count: 0, is_custom: isCustom, emoji_name: emojiName }
  const users = r.users.includes(me) ? r.users.filter((u) => u !== me) : [...r.users, me]
  if (users.length) all[key] = { ...r, users, count: users.length }
  else delete all[key]
  return JSON.stringify(all)
}
