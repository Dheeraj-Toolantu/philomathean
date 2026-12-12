// Pure rules for app announcements (no Firebase imports, so they are unit-tested in tests/integration).

export const ANNOUNCEMENT_KINDS = [
  { id: 'announcement', label: 'Announcement' },
  { id: 'update', label: 'Update' },
  { id: 'offer', label: 'Offer / Ad' },
]
export const AUDIENCES = [
  { id: 'all', label: 'Everyone' },
  { id: 'free', label: 'Free students & visitors' },
  { id: 'gold', label: 'Gold members' },
]
export const LIMITS = { title: 80, body: 600, linkLabel: 30 }

export const kindLabel = (kind) => ANNOUNCEMENT_KINDS.find((item) => item.id === kind)?.label || 'Announcement'
export const audienceLabel = (audience) => AUDIENCES.find((item) => item.id === audience)?.label || 'Everyone'

const millis = (value) => {
  if (!value) return 0
  if (typeof value === 'number') return value
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}
export const announcementTime = (item) => millis(item.createdAt) || millis(item.updatedAt)

// "Visible until" is a date: the announcement stays up to the end of that day.
export const isExpired = (item, now = Date.now()) => Boolean(item.expiresOn) && now > Date.parse(`${item.expiresOn}T23:59:59`)

// What one person sees in the app: published, not expired, meant for them (Gold members, or everyone else), newest first.
export const visibleAnnouncements = (items, { member = false, now = Date.now() } = {}) => items
  .filter((item) => item.published !== false && !isExpired(item, now))
  .filter((item) => !item.audience || item.audience === 'all' || item.audience === (member ? 'gold' : 'free'))
  .sort((first, second) => announcementTime(second) - announcementTime(first))

const isWebLink = (value) => /^https:\/\/[^\s/$.?#].[^\s]*$/i.test(value) || /^(tel:|mailto:)\S+$/i.test(value)

export const validateAnnouncement = (values) => {
  const errors = {}
  const title = String(values.title || '').trim()
  const body = String(values.body || '').trim()
  if (!title) errors.title = 'Give it a short title.'
  else if (title.length > LIMITS.title) errors.title = `Keep the title under ${LIMITS.title} characters.`
  if (!body) errors.body = 'Write the message students will read.'
  else if (body.length > LIMITS.body) errors.body = `Keep the message under ${LIMITS.body} characters.`
  if (!ANNOUNCEMENT_KINDS.some((item) => item.id === values.kind)) errors.kind = 'Choose a type.'
  if (!AUDIENCES.some((item) => item.id === values.audience)) errors.audience = 'Choose who should see it.'
  const link = String(values.linkUrl || '').trim()
  if (link && !isWebLink(link)) errors.linkUrl = 'Use a full https:// web address (or tel: / mailto:).'
  if (String(values.linkLabel || '').trim().length > LIMITS.linkLabel) errors.linkLabel = `Keep the button text under ${LIMITS.linkLabel} characters.`
  if (values.expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(values.expiresOn)) errors.expiresOn = 'Pick a date.'
  return errors
}

// The text of the phone notification: the title, and the message shortened to what a lock screen shows.
export const pushPayloadText = (item) => {
  const body = String(item.body || '').replace(/\s+/g, ' ').trim()
  return { title: String(item.title || '').trim().slice(0, LIMITS.title), body: body.length > 180 ? `${body.slice(0, 177)}…` : body }
}
