import { PushNotifications } from '@capacitor/push-notifications'
import { registerPushDevice } from '../firebase/announcements'
import { isCapacitorApp, platform } from './platform'

// Phone notifications for announcements (sent from the admin panel through Firebase Cloud Messaging).
// Android needs android/app/google-services.json at build time (vite.config.js turns this on only then, because
// registering without it would stop the app). iOS needs GoogleService-Info.plist; without it iOS hands back a raw APNs
// token, which Firebase can't use, so it isn't registered.
const androidReady = import.meta.env.VITE_PUSH_ANDROID === 'true'
// The Expo app (expo-app/) has no phone notifications yet: Expo Go can't receive Firebase pushes.
export const pushSupported = isCapacitorApp && (platform === 'ios' || (platform === 'android' && androidReady))
const ASKED_KEY = 'push-asked'
const isRawApnsToken = (token) => /^[0-9a-f]{64}$/i.test(token)

let token = ''
let profile = { audience: 'free', uid: null }
let started = false

const save = () => (token && !isRawApnsToken(token) ? registerPushDevice(token, platform, profile.audience, profile.uid).catch(() => {}) : undefined)

// Call on start and whenever the account changes: keeps this device's audience (free / Gold) up to date.
export const updatePushProfile = ({ member, uid }) => {
  const next = { audience: member ? 'gold' : 'free', uid: uid || null }
  if (next.audience === profile.audience && next.uid === profile.uid) return
  profile = next
  save()
}

export const startPush = async (onOpenAnnouncement) => {
  if (!pushSupported || started) return
  started = true
  try {
    await PushNotifications.addListener('registration', ({ value }) => { token = value; save() })
    await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => onOpenAnnouncement(notification?.data?.announcementId || ''))
    if (platform === 'android') await PushNotifications.createChannel({ id: 'announcements', name: 'Announcements & offers', description: 'News, updates and offers from Philomathean', importance: 4, visibility: 1 }).catch(() => {})
    let { receive } = await PushNotifications.checkPermissions()
    // Ask once, on first launch; later the student can turn notifications on in the phone's settings.
    if (receive === 'prompt' || receive === 'prompt-with-rationale') {
      if (localStorage.getItem(ASKED_KEY)) return
      localStorage.setItem(ASKED_KEY, '1')
      receive = (await PushNotifications.requestPermissions()).receive
    }
    if (receive === 'granted') await PushNotifications.register()
  } catch {
    // Notifications are a bonus: the inbox works without them.
  }
}

export const pushPermission = async () => {
  if (!pushSupported) return 'unsupported'
  try { return (await PushNotifications.checkPermissions()).receive } catch { return 'unsupported' }
}
