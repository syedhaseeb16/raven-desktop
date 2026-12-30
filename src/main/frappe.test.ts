import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractCsrf, extractSiteName, extractTimeZone, normaliseServerUrl, serverError } from './frappe.ts'

test('extractCsrf', () => {
  assert.equal(extractCsrf('<script>window.csrf_token = "ab12cd"</script>'), 'ab12cd')
  assert.equal(extractCsrf('<html>no token</html>'), null)
})

test('serverError', () => {
  const sm = JSON.stringify([JSON.stringify({ message: 'Bad <b>thing</b>' })])
  assert.equal(serverError({ _server_messages: sm }, 417), 'Bad thing')
  assert.equal(serverError({ message: 'Invalid Login. Try again.' }, 401), 'Invalid Login. Try again.')
  assert.equal(serverError({}, 500), 'HTTP 500')
})

test('extractSiteName', () => {
  assert.equal(extractSiteName('frappe.boot = JSON.parse("{\\"sitename\\":\\"erp.localhost\\",\\"x\\":1}")'), 'erp.localhost')
  assert.equal(extractSiteName('{"sitename": "chat.example.com"}'), 'chat.example.com')
  assert.equal(extractSiteName('<html>nothing</html>'), null)
})

test('normaliseServerUrl', () => {
  assert.equal(normaliseServerUrl('erp.example.com'), 'https://erp.example.com')
  assert.equal(normaliseServerUrl(' https://erp.example.com/raven/channel/x '), 'https://erp.example.com')
  assert.equal(normaliseServerUrl('http://localhost:8000'), 'http://localhost:8000')
  assert.equal(normaliseServerUrl('HTTPS://Chat.Example.com/'), 'https://chat.example.com')
  assert.equal(normaliseServerUrl('not a url'), null)
  assert.equal(normaliseServerUrl('ftp://example.com'), null)
  assert.equal(normaliseServerUrl(''), null)
})

test('extractTimeZone', () => {
  assert.equal(extractTimeZone('\\"time_zone\\":{\\"system\\":\\"Asia/Karachi\\",\\"user\\":\\"Asia/Kolkata\\"}'), 'Asia/Karachi')
  assert.equal(extractTimeZone('"time_zone": {"system": "Europe/London"}'), 'Europe/London')
  assert.equal(extractTimeZone('nothing'), null)
})
