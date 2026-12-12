import { useSyncExternalStore } from 'react'
import { getSession, subscribeSession } from '../firebase/student'
import { hasGold } from '../student/access'
import { getSaved, subscribeSaved } from './files'
import { getItem, setItem } from './store'

// Signed-in account, and whether it may open members-only documents (solutions): an active Gold plan.
export const useAccount = () => {
  const session = useSyncExternalStore(subscribeSession, getSession)
  return { session, member: session.role === 'admin' || hasGold(session.profile) }
}

export const useSavedList = () => useSyncExternalStore(subscribeSaved, getSaved)

// "Continue where you left off": the last few documents opened, newest first.
const RECENT_KEY = 'recently-opened-v1'
let recent = null
const recentListeners = new Set()
const loadRecent = async () => { if (!recent) { recent = (await getItem(RECENT_KEY)) || []; recentListeners.forEach((listener) => listener()) } }
export const rememberOpened = (paper, set) => {
  const entry = { paperId: paper.id, setKey: set?.key || '', kind: paper.kind, name: set?.name || paper.name, code: set?.code || paper.code, subjectLabel: paper.subjectLabel, subjectKey: paper.subjectKey, pathway: paper.pathway, at: Date.now() }
  recent = [entry, ...(recent || []).filter((item) => item.paperId !== paper.id)].slice(0, 8)
  setItem(RECENT_KEY, recent)
  recentListeners.forEach((listener) => listener())
}
const subscribeRecent = (listener) => { recentListeners.add(listener); loadRecent(); return () => recentListeners.delete(listener) }
export const useRecent = () => useSyncExternalStore(subscribeRecent, () => recent)
