import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isNewer, parseUpdateDoc } from './updateCheck.ts'

test('isNewer', () => {
  assert.equal(isNewer('0.2.0', '0.1.0'), true)
  assert.equal(isNewer('0.1.10', '0.1.9'), true)
  assert.equal(isNewer('1.0.0', '0.9.9'), true)
  assert.equal(isNewer('0.1.0', '0.1.0'), false)
  assert.equal(isNewer('0.1.0', '0.2.0'), false)
})

test('parseUpdateDoc', () => {
  assert.deepEqual(parseUpdateDoc('﻿0.1.0'), { version: '0.1.0', link: undefined, notes: '' })
  const d = parseUpdateDoc('Version 0.2.0\nhttps://drive.google.com/x?id=1\nChannel groups and note images')
  assert.equal(d?.version, '0.2.0')
  assert.equal(d?.link, 'https://drive.google.com/x?id=1')
  assert.equal(d?.notes, 'Channel groups and note images')
  assert.equal(parseUpdateDoc('no version here'), null)
})
