const test = require('node:test')
const assert = require('node:assert/strict')
const { buildMessage, audienceFilter } = require('../src/announcementPush')

test('notification messages carry the announcement and a lock-screen sized text', () => {
  const message = buildMessage('a1', { title: 'New papers', body: 'word '.repeat(80), kind: 'update', imageUrl: 'https://example.com/a.png' }, 'tok')
  assert.equal(message.token, 'tok')
  assert.equal(message.data.announcementId, 'a1')
  assert.equal(message.android.notification.channelId, 'announcements')
  assert.ok(message.notification.body.length <= 178)
  assert.equal(message.notification.imageUrl, 'https://example.com/a.png')
  assert.equal(buildMessage('a2', { title: 't', body: 'b' }, 'x').notification.imageUrl, undefined)
})

test('audiences map to device groups', () => {
  assert.equal(audienceFilter('all'), null)
  assert.equal(audienceFilter('gold'), 'gold')
  assert.equal(audienceFilter('free'), 'free')
  assert.equal(audienceFilter(undefined), null)
})
