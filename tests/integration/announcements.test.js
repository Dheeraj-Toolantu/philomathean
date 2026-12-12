import test from 'node:test'
import assert from 'node:assert/strict'
import { isExpired, pushPayloadText, validateAnnouncement, visibleAnnouncements } from '../../src/firebase/announcementRules.js'

const base = { title: 'New papers', body: 'May/June 2026 papers are in.', kind: 'update', audience: 'all', published: true }

test('announcements are validated before saving', () => {
  assert.deepEqual(validateAnnouncement(base), {})
  assert.ok(validateAnnouncement({ ...base, title: '' }).title)
  assert.ok(validateAnnouncement({ ...base, body: 'x'.repeat(601) }).body)
  assert.ok(validateAnnouncement({ ...base, kind: 'spam' }).kind)
  assert.ok(validateAnnouncement({ ...base, linkUrl: 'javascript:alert(1)' }).linkUrl)
  assert.ok(validateAnnouncement({ ...base, linkUrl: 'http://insecure.example.com' }).linkUrl)
  assert.deepEqual(validateAnnouncement({ ...base, linkUrl: 'https://wa.me/919324164073', linkLabel: 'Chat with us' }), {})
})

test('students see published, current announcements meant for them, newest first', () => {
  const now = Date.parse('2026-12-12T10:00:00')
  const items = [
    { ...base, id: 'old', createdAt: { seconds: 1000 } },
    { ...base, id: 'new', createdAt: { seconds: 2000 } },
    { ...base, id: 'draft', published: false, createdAt: { seconds: 3000 } },
    { ...base, id: 'gold', audience: 'gold', createdAt: { seconds: 4000 } },
    { ...base, id: 'free', audience: 'free', createdAt: { seconds: 5000 } },
    { ...base, id: 'expired', expiresOn: '2026-12-11', createdAt: { seconds: 6000 } },
    { ...base, id: 'today', expiresOn: '2026-12-12', createdAt: { seconds: 7000 } },
  ]
  assert.deepEqual(visibleAnnouncements(items, { member: false, now }).map((item) => item.id), ['today', 'free', 'new', 'old'])
  assert.deepEqual(visibleAnnouncements(items, { member: true, now }).map((item) => item.id), ['today', 'gold', 'new', 'old'])
  assert.equal(isExpired({ expiresOn: '2026-12-12' }, now), false)
})

test('phone notification text is trimmed for the lock screen', () => {
  const text = pushPayloadText({ title: ' Hello ', body: 'word '.repeat(60) })
  assert.equal(text.title, 'Hello')
  assert.ok(text.body.length <= 178)
  assert.ok(text.body.endsWith('…'))
})
