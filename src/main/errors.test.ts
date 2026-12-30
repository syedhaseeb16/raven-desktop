import { test } from 'node:test'
import assert from 'node:assert/strict'
import { friendlyError, OFFLINE_MSG } from './errors.ts'

test('friendlyError', () => {
  assert.equal(friendlyError('net::ERR_NETWORK_CHANGED'), OFFLINE_MSG)
  assert.equal(friendlyError('request to https://x failed, reason: getaddrinfo ENOTFOUND erp.sarmaaya.pk'), OFFLINE_MSG)
  assert.equal(friendlyError('net::ERR_CERT_DATE_INVALID'), 'Something went wrong – please try again.')
  assert.equal(friendlyError('You do not have permission'), 'You do not have permission')
})
