import { useSyncExternalStore } from 'react'
import { loadPublishedPapers } from '../firebase/content'
import { describePaper, pairPapers } from '../components/site/paperInfo'
import { getItem, setItem } from './store'

// The whole paper index, shared by every screen. It opens instantly from the copy saved on the device last time,
// then refreshes from Firestore in the background (and works offline with the saved copy).
const CACHE_KEY = 'paper-index-v1'
const KEEP = ['id', 'title', 'pathway', 'subjectName', 'subjectCode', 'subject', 'paperType', 'resourceType', 'year', 'session', 'topic', 'access', 'freeDownloadUrl', 'resourceId', 'level']
const compact = (paper) => Object.fromEntries(KEEP.filter((key) => paper[key] != null && paper[key] !== '').map((key) => [key, paper[key]]))

let state = { status: 'loading', papers: [], savedAt: 0, refreshing: false, error: '' }
const listeners = new Set()
const emit = (next) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()) }
let started = false

const refresh = async () => {
  emit({ refreshing: true, error: '' })
  try {
    const items = await loadPublishedPapers((partial, done) => { if (!done && !state.papers.length) emit({ status: 'ready', papers: partial.map(describePaper) }) })
    const raw = items.map(compact)
    emit({ status: 'ready', papers: raw.map(describePaper), savedAt: Date.now(), refreshing: false })
    setItem(CACHE_KEY, { savedAt: Date.now(), papers: raw })
  } catch {
    emit({ status: state.papers.length ? 'ready' : 'error', refreshing: false, error: 'offline' })
  }
}
const start = async () => {
  if (started) return
  started = true
  const cached = await getItem(CACHE_KEY)
  if (cached?.papers?.length) emit({ status: 'ready', papers: cached.papers.map(describePaper), savedAt: cached.savedAt })
  refresh()
}
export const refreshLibrary = () => (state.refreshing ? undefined : refresh())
const subscribe = (listener) => { start(); listeners.add(listener); return () => listeners.delete(listener) }
export const useLibrary = () => useSyncExternalStore(subscribe, () => state)

// The three documents this app is about. Examiner reports, grade thresholds etc. stay on the website.
export const DOCS = [
  { slot: 'questionPaper', kind: 'question-paper', label: 'Question paper', short: 'Paper' },
  { slot: 'markScheme', kind: 'mark-scheme', label: 'Mark scheme', short: 'Mark scheme' },
  { slot: 'solvedQuestionPaper', kind: 'solved-question-paper', label: 'Solution', short: 'Solution' },
]
const APP_KINDS = new Set(DOCS.map((doc) => doc.kind))
export const docInfo = (kind) => DOCS.find((doc) => doc.kind === kind) || DOCS[0]

// Subjects of one pathway, with how many papers and solutions each has.
export const subjectsOf = (papers, pathway) => {
  const subjects = new Map()
  for (const paper of papers) {
    if (paper.pathway !== pathway || !APP_KINDS.has(paper.kind)) continue
    if (!subjects.has(paper.subjectKey)) subjects.set(paper.subjectKey, { key: paper.subjectKey, label: paper.subjectLabel, code: paper.subjectCode, papers: 0, solutions: 0, years: new Set() })
    const subject = subjects.get(paper.subjectKey)
    if (paper.kind === 'question-paper') subject.papers += 1
    if (paper.kind === 'solved-question-paper') subject.solutions += 1
    if (paper.year) subject.years.add(paper.year)
  }
  return [...subjects.values()].map((subject) => {
    const years = [...subject.years].sort()
    return { ...subject, range: years.length ? (years.length > 1 ? `${years[0]}–${years.at(-1)}` : String(years[0])) : '' }
  }).sort((first, second) => first.label.localeCompare(second.label) || first.code.localeCompare(second.code))
}

// Paper sets (question paper + its mark scheme + its solution) for one subject.
export const setsOf = (papers, subjectKey) => pairPapers(papers.filter((paper) => paper.subjectKey === subjectKey && APP_KINDS.has(paper.kind)))

// Subject and Code dropdowns on the Papers screen: nothing chosen.
export const EMPTY_FILTER = { subject: '', code: '' }
