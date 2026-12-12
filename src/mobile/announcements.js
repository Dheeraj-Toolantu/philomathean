import { useSyncExternalStore } from 'react'
import { subscribeAnnouncements } from '../firebase/announcements'
import { visibleAnnouncements } from '../firebase/announcementRules'
import { getItem, setItem } from './store'

// Announcements, updates and offers from the admin panel, live while the app is open and kept on the device for offline
// use. Which ones the student has read, and which pop-ups they have already seen, are remembered on the device.
const CACHE_KEY = 'announcements-v1'
const READ_KEY = 'announcements-read-v1'
let state = { items: null, read: new Set(), popupsSeen: new Set() }
const listeners = new Set()
const emit = (next) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()) }
let started = false

// Timestamps don't survive IndexedDB as Firestore objects; keep them as milliseconds.
const plain = (item) => ({ ...item, createdAt: item.createdAt?.toMillis?.() ?? item.createdAt ?? 0, updatedAt: item.updatedAt?.toMillis?.() ?? item.updatedAt ?? 0, pushSentAt: null })
const saveMarks = () => setItem(READ_KEY, { read: [...state.read].slice(-300), popupsSeen: [...state.popupsSeen].slice(-300) })

const start = async () => {
  if (started) return
  started = true
  const [cached, marks] = await Promise.all([getItem(CACHE_KEY), getItem(READ_KEY)])
  emit({ items: cached || state.items, read: new Set(marks?.read || []), popupsSeen: new Set(marks?.popupsSeen || []) })
  subscribeAnnouncements((items) => {
    if (!items) return emit({ items: state.items || [] })
    const list = items.map(plain)
    emit({ items: list })
    setItem(CACHE_KEY, list)
  })
}
const subscribe = (listener) => { start(); listeners.add(listener); return () => listeners.delete(listener) }
const useStore = () => useSyncExternalStore(subscribe, () => state)

export const markAllRead = (items) => { emit({ read: new Set([...state.read, ...items.map((item) => item.id)]) }); saveMarks() }
export const markPopupSeen = (id) => { emit({ popupsSeen: new Set([...state.popupsSeen, id]), read: new Set([...state.read, id]) }); saveMarks() }

export const useAnnouncements = (member) => {
  const store = useStore()
  const items = store.items ? visibleAnnouncements(store.items, { member }) : null
  const unread = items ? items.filter((item) => !store.read.has(item.id)).length : 0
  // The newest pop-up the student hasn't seen yet, if any.
  const popup = items?.find((item) => item.popup && !store.popupsSeen.has(item.id)) || null
  return { items, unread, popup, read: store.read }
}
