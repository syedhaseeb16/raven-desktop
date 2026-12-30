// Keyboard shortcut labels per platform. Handlers accept ⌘ or Ctrl everywhere; labels show what this OS uses.
export const isMac = window.raven.platform === 'darwin'

// Write labels Mac-style ('⌘⇧K', '⌥↑'); on Windows/Linux they read 'Ctrl+Shift+K', 'Alt+↑'.
export const kbd = (s: string) => isMac ? s : s.replace(/⌘/g, 'Ctrl+').replace(/⇧/g, 'Shift+').replace(/⌥/g, 'Alt+')

import { CHEATS } from './cheats'

export const SHORTCUTS: [string, [string, string][]][] = [
  ['Navigation', [
    ['⌘K', 'Search / jump to a conversation'],
    ['⌘N', 'Find or start a direct message'],
    ['⌥↑ / ⌥↓', 'Previous / next conversation'],
    ['⌥⇧↑ / ⌥⇧↓', 'Previous / next unread conversation'],
    ['⌘⇧T', 'Threads'],
    ['⌘⇧M', 'Activity (mentions & reactions)'],
    ['⌘⇧S', 'Later (saved messages)'],
    ['⌘⇧N', 'Notes'],
    ['⌘⇧D', 'Collapse / pin the sidebar'],
    ['⌘,', 'Preferences'],
    ['⌘/', 'Show keyboard shortcuts']
  ]],
  ['Messages', [
    ['Enter', 'Send message'],
    ['⌘Enter', 'Send message (also inside a list)'],
    ['⇧Enter', 'New line (in a list: new line without a bullet)'],
    ['↑', 'Edit your last message (in an empty composer)'],
    ['Esc', 'Cancel edit / close pop-ups']
  ]],
  ['Formatting', [
    ['⌘B', 'Bold'],
    ['⌘I', 'Italic'],
    ['⌘⇧X', 'Strikethrough'],
    ['⌘E', 'Inline code'],
    ['⌘⇧U', 'Add link'],
    ['> space', 'Quote'],
    ['``` ', 'Code block'],
    ['- space / 1. space', 'Bulleted / numbered list']
  ]],
  ['Effects (type !! in a message)', CHEATS.map(([c, what]) => [`!!${c}`, what])]
]
