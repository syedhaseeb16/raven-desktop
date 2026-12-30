import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseServer, setServerTimeZone, textToHtml } from './format.ts'
setServerTimeZone('Asia/Karachi')

test('parseServer reads server wall time in the server zone (PKT here)', () => {
  assert.equal(parseServer('2026-12-07 10:21:33.123456').toISOString(), '2026-12-07T05:21:33.123Z')
})

test('textToHtml escapes and wraps lines', () => {
  assert.equal(textToHtml(' hi <b>&\nthere \n'), '<p>hi &lt;b&gt;&amp;</p><p>there</p>')
})

import { mentionsToHtml } from './format.ts'

test('mentionsToHtml wraps picked mentions, longest first, escaped', () => {
  const html = mentionsToHtml('hi @Ali Khan and @Ali <x>', [{ id: 'ali@x.pk', label: 'Ali' }, { id: 'ak@x.pk', label: 'Ali Khan' }])
  assert.equal(html,
    '<p>hi <span class="mention" data-type="userMention" data-id="ak@x.pk" data-label="Ali Khan">@Ali Khan</span>' +
    ' and <span class="mention" data-type="userMention" data-id="ali@x.pk" data-label="Ali">@Ali</span> &lt;x&gt;</p>')
  assert.equal(mentionsToHtml('plain @text', []), '<p>plain @text</p>')
})

import { formatToHtml } from './format.ts'

test('formatToHtml: inline styles', () => {
  assert.equal(formatToHtml('**b** *i* _i2_ ~s~ `a*b*_c_`'),
    '<p><strong>b</strong> <em>i</em> <em>i2</em> <s>s</s> <code>a*b*_c_</code></p>')
})

test('formatToHtml: links keep underscores, trailing period stays outside, [text](url)', () => {
  assert.equal(formatToHtml('see https://x.pk/a_b_c. and [docs](https://d.pk/x_y)'),
    '<p>see <a href="https://x.pk/a_b_c">https://x.pk/a_b_c</a>. and <a href="https://d.pk/x_y">docs</a></p>')
})

test('formatToHtml: code block and quote, escaped', () => {
  assert.equal(formatToHtml('```\nif (a < b) **x**\n```\n> quoted *it*\nafter'),
    '<pre><code>if (a &lt; b) **x**</code></pre><blockquote><p>quoted <em>it</em></p></blockquote><p>after</p>')
})

test('formatToHtml: mention names with underscores are not italicised', () => {
  assert.equal(formatToHtml('hi @a_b_c', [{ id: 'abc@x.pk', label: 'a_b_c' }]),
    '<p>hi <span class="mention" data-type="userMention" data-id="abc@x.pk" data-label="a_b_c">@a_b_c</span></p>')
})

test('formatToHtml: no html injection through link text or url', () => {
  assert.equal(formatToHtml('[<img src=x>](https://a.pk/"onmouseover=1)'),
    '<p>[&lt;img src=x&gt;](<a href="https://a.pk/">https://a.pk/</a>"onmouseover=1)</p>')
})

import { toServer } from './format.ts'

test('toServer gives server wall time and round-trips through parseServer', () => {
  const d = new Date('2026-12-07T04:30:00Z')
  assert.equal(toServer(d), '2026-12-07 09:30:00')
  assert.equal(parseServer(toServer(d)).getTime(), d.getTime())
})

import { trimEmpty } from './format.ts'

test('trimEmpty drops blank lines around a message and collapses runs inside', () => {
  assert.equal(trimEmpty('<p></p><p>hi</p><p><br></p><p>&nbsp;</p>'), '<p>hi</p>')
  assert.equal(trimEmpty('<p>a</p><p></p><p><br></p><p></p><p>b</p>'), '<p>a</p><p></p><p>b</p>')
  assert.equal(trimEmpty('<p>a</p><p>b</p>'), '<p>a</p><p>b</p>')
})

test('parseServer handles a zone with daylight saving', () => {
  setServerTimeZone('Europe/London')
  assert.equal(parseServer('2026-07-01 12:00:00').toISOString(), '2026-07-01T11:00:00.000Z') // BST, UTC+1
  assert.equal(parseServer('2026-01-15 12:00:00').toISOString(), '2026-01-15T12:00:00.000Z') // GMT
  setServerTimeZone('Asia/Karachi')
})
