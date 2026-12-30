import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cheatToEmoji, findCheat } from './cheats.ts'

test('findCheat spots codes anywhere, with optional text after', () => {
  assert.equal(findCheat('haha !!snap')?.[1], 'snap')
  assert.equal(findCheat('!!Bravo now')?.[1], 'Bravo')
  assert.equal(findCheat('!!birthday Ali Khan\nsecond line')?.[2], 'Ali Khan')
  assert.equal(findCheat('!!rain 🍕')?.[2], '🍕')
  assert.equal(findCheat('wow!! nice'), null)
  assert.equal(findCheat('!!shake'), null) // removed
  assert.equal(findCheat('!!snapshot'), null) // whole words only
})

test('cheatToEmoji shows codes as their emoji', () => {
  assert.equal(cheatToEmoji('<p>great work !!bravo Sara</p>'), '<p>great work 👏 Sara</p>')
  assert.equal(cheatToEmoji('!!Birthday !!snapshot'), '🎂 !!snapshot')
})

test('codes that share a start pick the right one', () => {
  assert.equal(findCheat('!!rainbow')?.[1], 'rainbow')
  assert.equal(findCheat('!!rain 🍕')?.[1], 'rain')
  assert.equal(cheatToEmoji('!!gm !!gn !!lunch'), '☀️ 🌙 🍽️')
})

test('flash messages', async () => {
  const { findFlash, stripFlash, flashOnly, flashHtml } = await import('./cheats.ts')
  assert.equal(findFlash('hey #HELP#ME[Server is down!] now'), 'Server is down!')
  assert.equal(findFlash('#HELP#ME[]'), null)
  assert.equal(findFlash('no code'), null)
  assert.equal(stripFlash('hey #HELP#ME[secret] there'), 'hey  there')
  assert.equal(flashOnly('<p>#HELP#ME[Call me]</p>'), true)
  assert.equal(flashOnly('<p>#HELP#ME[Call me]</p>'), true) // same answer twice (no regex state)
  assert.equal(flashOnly('<p>Hi #HELP#ME[Call me]</p>'), false)
  assert.equal(flashHtml('<p>#HELP#ME[Call me]</p>', false), '<p></p>')
  assert.equal(flashHtml('<p>#HELP#ME[Call me]</p>', true), '<p><span class="flash-sent">⚡ Flash: Call me</span></p>')
})

test('flash pranks pick by word', async () => {
  const { flashPrank } = await import('./cheats.ts')
  assert.equal(flashPrank('bee teaser'), 'bee')
  assert.equal(flashPrank('Spiders!'), 'spider')
  assert.equal(flashPrank('FIRE'), 'fire')
  assert.equal(flashPrank('beer time'), null) // whole words only
  assert.equal(flashPrank('Call me'), null)
})
