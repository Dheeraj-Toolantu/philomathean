// Sends an app announcement as a phone notification (admin panel → Announcements → "Send a phone notification").
// Phones register in pushDevices/{token} when the student allows notifications; Firebase Cloud Messaging delivers to
// both Android and iOS (iOS through the APNs key uploaded in Firebase console → Project settings → Cloud Messaging).
const admin = require('firebase-admin')
const { HttpsError } = require('firebase-functions/v2/https')

if (!admin.apps.length) admin.initializeApp({ storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'philomathean-a2c93.firebasestorage.app' })

const BATCH = 500 // FCM's limit per sendEach call
const DEAD_TOKEN_CODES = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'])

const shorten = (text, max) => { const clean = String(text || '').replace(/\s+/g, ' ').trim(); return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean }

// Which registered devices an audience reaches: everyone, or only free / only Gold devices.
const audienceFilter = (audience) => (audience === 'free' || audience === 'gold' ? audience : null)

// The FCM message for one device token.
const buildMessage = (id, item, token) => {
  const title = shorten(item.title, 80)
  const body = shorten(item.body, 178)
  const image = item.imageUrl || undefined
  return {
    token,
    notification: { title, body, ...(image ? { imageUrl: image } : {}) },
    data: { announcementId: id, kind: String(item.kind || 'announcement') },
    android: { priority: 'high', notification: { channelId: 'announcements', color: '#1e3989', ...(image ? { imageUrl: image } : {}) } },
    apns: { payload: { aps: { sound: 'default', 'mutable-content': 1 } }, ...(image ? { fcmOptions: { imageUrl: image } } : {}) },
  }
}

const sendAnnouncementPush = async (request) => {
  if (request.auth?.token?.admin !== true) throw new HttpsError('permission-denied', 'Only administrators can send notifications.')
  const id = String(request.data?.id || '')
  if (!id) throw new HttpsError('invalid-argument', 'Missing announcement id.')
  const db = admin.firestore()
  const ref = db.collection('announcements').doc(id)
  const snapshot = await ref.get()
  if (!snapshot.exists) throw new HttpsError('not-found', 'That announcement no longer exists.')
  const item = snapshot.data()
  if (item.published === false) throw new HttpsError('failed-precondition', 'Publish the announcement before sending a notification.')

  const audience = audienceFilter(item.audience)
  const devices = await (audience ? db.collection('pushDevices').where('audience', '==', audience) : db.collection('pushDevices')).get()
  const tokens = devices.docs.map((doc) => doc.id)
  let sent = 0
  let failed = 0
  const dead = []
  for (let start = 0; start < tokens.length; start += BATCH) {
    const chunk = tokens.slice(start, start + BATCH)
    const result = await admin.messaging().sendEach(chunk.map((token) => buildMessage(id, item, token)))
    result.responses.forEach((response, index) => {
      if (response.success) sent += 1
      else { failed += 1; if (DEAD_TOKEN_CODES.has(response.error?.code)) dead.push(chunk[index]) }
    })
  }
  // Uninstalled apps: forget their tokens so the list stays accurate.
  for (let start = 0; start < dead.length; start += BATCH) {
    const batch = db.batch()
    dead.slice(start, start + BATCH).forEach((token) => batch.delete(db.collection('pushDevices').doc(token)))
    await batch.commit()
  }
  const pushResult = { sent, failed, removed: dead.length, devices: tokens.length }
  await ref.update({ pushSentAt: admin.firestore.FieldValue.serverTimestamp(), pushResult, push: true })
  return pushResult
}

module.exports = { sendAnnouncementPush, buildMessage, audienceFilter }
