import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toggleReaction } from './reactions.ts'

test('toggleReaction adds, joins and removes', () => {
  const a = JSON.parse(toggleReaction(undefined, '👍', 'me', '+1'))
  assert.deepEqual(a['👍'], { reaction: '👍', users: ['me'], count: 1, is_custom: false, emoji_name: '+1' })
  const withOther = JSON.stringify({ x: { reaction: '👍', users: ['ali'], count: 1 } })
  assert.deepEqual(JSON.parse(toggleReaction(withOther, '👍', 'me')).x.users, ['ali', 'me'])
  assert.deepEqual(JSON.parse(toggleReaction(JSON.stringify({ x: { reaction: '👍', users: ['me'], count: 1 } }), '👍', 'me')), {})
})
