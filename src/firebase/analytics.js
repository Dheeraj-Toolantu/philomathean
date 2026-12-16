// Simple, privacy-friendly site analytics, stored in Firestore and shown in the admin panel (Analytics tab).
//
//   siteVisitors/{visitorId}   one document per browser / app install: { firstSeen, lastSeen, visits, source }
//   paperViews/{paperId}       one document per past-paper file: { views, lastViewedAt, kind, title, subject…, year, session }
//
// The visitor id is a random string kept in this browser's localStorage; nothing about the person is stored.
// A visit is counted once per browsing session, and a paper view once per paper per session, so refreshing
// a page doesn't inflate the numbers. The rules (firestore.rules) only let anyone add 1 to a counter, never
// read or change anything else, and they ignore a second visit from the same browser within 20 minutes.
import { collection, doc, getAggregateFromServer, getCountFromServer, getDocs, increment, limit, orderBy, query, serverTimestamp, setDoc, sum, updateDoc, where } from 'firebase/firestore'
import { db } from './config'

const visitors = collection(db, 'siteVisitors')
const paperViews = collection(db, 'paperViews')

const store = (kind) => { try { return window[kind] } catch { return null } }
const read = (kind, key) => { try { return store(kind)?.getItem(key) ?? null } catch { return null } }
const write = (kind, key, value) => { try { store(kind)?.setItem(key, value) } catch { /* storage blocked: still count, just not de-duplicated */ } }

const randomId = () => {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
const visitorId = () => {
  let id = read('localStorage', 'phl_vid')
  if (!id || !/^[a-f0-9]{32}$/.test(id)) { id = randomId(); write('localStorage', 'phl_vid', id); write('localStorage', 'phl_vid_saved', '') }
  return id
}

// Counts this browsing session as one visit. source: 'web' (website) or 'app' (phone & tablet app).
export const trackVisit = async (source = 'web') => {
  if (read('sessionStorage', 'phl_visit')) return
  write('sessionStorage', 'phl_visit', '1')
  const id = visitorId()
  const ref = doc(visitors, id)
  try {
    if (read('localStorage', 'phl_vid_saved') === '1') {
      await updateDoc(ref, { visits: increment(1), lastSeen: serverTimestamp() })
    } else {
      await setDoc(ref, { visits: 1, firstSeen: serverTimestamp(), lastSeen: serverTimestamp(), source })
      write('localStorage', 'phl_vid_saved', '1')
    }
  } catch {
    // A visit within 20 minutes of the last one is refused by the rules on purpose; analytics never breaks the page.
  }
}

const text = (value, max = 160) => value == null || value === '' ? null : String(value).slice(0, max)
const KINDS = ['question-paper', 'mark-scheme', 'solved-question-paper', 'examiner-report', 'grade-thresholds', 'topic-practice']

// Counts one view of a past-paper document (question paper, mark scheme, solved paper…) that was actually opened.
export const trackPaperView = async (paper, source = 'web') => {
  const id = paper?.resourceId || paper?.id
  if (!id || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) return
  const seen = read('sessionStorage', 'phl_seen') || ''
  if (seen.split(',').includes(id)) return
  write('sessionStorage', 'phl_seen', `${seen.split(',').slice(-200).join(',')},${id}`)
  const ref = doc(paperViews, id)
  try {
    await updateDoc(ref, { views: increment(1), lastViewedAt: serverTimestamp() })
  } catch {
    // First view of this paper ever: create its counter with the details the admin table needs.
    await setDoc(ref, {
      views: 1, lastViewedAt: serverTimestamp(), source,
      kind: KINDS.includes(paper.kind) ? paper.kind : 'question-paper',
      title: text(paper.title, 200), pathway: text(paper.pathway, 40), subjectName: text(paper.subjectName, 80), subjectCode: text(paper.subjectCode, 20),
      paperType: text(paper.paperType, 20), year: text(paper.year, 10), session: text(paper.session, 20), level: text(paper.level, 20),
    }).catch(() => {})
  }
}

// ---------- Admin: numbers for the Analytics tab (server-side counts, no documents downloaded) ----------
const since = (days) => { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - days); return date }
const count = async (q) => (await getCountFromServer(q)).data().count
const total = async (q, field) => (await getAggregateFromServer(q, { total: sum(field) })).data().total || 0

export const loadVisitorStats = async () => {
  const [unique, visits, today, week, month, app] = await Promise.all([
    count(visitors), total(visitors, 'visits'),
    count(query(visitors, where('lastSeen', '>=', since(0)))),
    count(query(visitors, where('lastSeen', '>=', since(6)))),
    count(query(visitors, where('lastSeen', '>=', since(29)))),
    count(query(visitors, where('source', '==', 'app'))),
  ])
  return { unique, visits, today, week, month, app }
}

export const loadPaperViewStats = async () => {
  const byKind = (kind) => total(query(paperViews, where('kind', '==', kind)), 'views')
  const [all, questionPaper, markScheme, solved] = await Promise.all([total(paperViews, 'views'), byKind('question-paper'), byKind('mark-scheme'), byKind('solved-question-paper')])
  return { all, questionPaper, markScheme, solved }
}

// The most viewed paper documents, with their details, for the per-paper table.
export const loadPaperViews = async (max = 3000) => (await getDocs(query(paperViews, orderBy('views', 'desc'), limit(max))))
  .docs.map((item) => ({ id: item.id, ...item.data() }))
