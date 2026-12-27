// Practice activities (PDFs, or interactive HTML pages such as games made with Claude) and each student's progress in them.
//   activities/{id}                          details; published ones are public, so anyone can play
//   activities/{id}/parts/{version}-{index}  the PDF or HTML file
//   activityProgress/{uid_activityId}        plays, scores and completion; the student writes, teachers read
//   activityStates/{uid_activityId}          what the activity itself saved (its localStorage); only the student reads it
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { newProgress, readState } from '../activities/bridge'
import { db } from './config'
import { deleteWithFile, downloadParts, saveWithFile } from './fileParts'

const clean = (value, max) => String(value ?? '').trim().slice(0, max)
const rows = (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
const activityRef = (id) => doc(db, 'activities', id)
const mine = (collectionName, uid, activityId) => doc(db, collectionName, `${uid}_${activityId}`)

// ---------- Activities ----------
export const listActivities = async (max = 500) => rows(await getDocs(query(collection(db, 'activities'), orderBy('createdAt', 'desc'), limit(max))))
export const listPublishedActivities = async () => rows(await getDocs(query(collection(db, 'activities'), where('published', '==', true))))
  .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
// Returns null when it doesn't exist or is hidden: the rules refuse both, so visitors can't tell which.
export const loadActivity = async (id) => {
  const snapshot = await getDoc(activityRef(id)).catch((error) => { if (error.code === 'permission-denied') return null; throw error })
  if (!snapshot?.exists()) return null
  const activity = { id, ...snapshot.data() }
  const bytes = await downloadParts(activityRef(id), activity)
  // Activities saved before PDFs were possible have no kind.
  return activity.kind === 'pdf' ? { ...activity, bytes } : { ...activity, html: new TextDecoder().decode(bytes) }
}
// `file` = { kind: 'pdf' | 'html', bytes }, only needed for a new activity or to replace its file.
export const saveActivity = (existing, values, file, teacher, onProgress) => saveWithFile(existing ? activityRef(existing.id) : doc(collection(db, 'activities')), existing, {
  title: clean(values.title, 120), subject: clean(values.subject, 60), topic: clean(values.topic, 80), description: clean(values.description, 500), published: Boolean(values.published), kind: file?.kind || existing?.kind || 'html',
  teacherUid: teacher.uid, teacherName: clean(teacher.name, 80), createdAt: existing?.createdAt || serverTimestamp(), updatedAt: serverTimestamp(),
}, file?.bytes, onProgress)
export const deleteActivity = (activity) => deleteWithFile(activityRef(activity.id), activity)

// ---------- Progress ----------
export const loadMyActivity = async (uid, activityId) => {
  const [progress, state] = await Promise.all([getDoc(mine('activityProgress', uid, activityId)), getDoc(mine('activityStates', uid, activityId))])
  const { plays, lastScore, bestScore, completed } = progress.exists() ? progress.data() : newProgress()
  return { progress: { plays, lastScore, bestScore, completed }, state: readState(state.data()?.state) }
}
export const saveProgress = (uid, name, activityId, progress) => setDoc(mine('activityProgress', uid, activityId), { studentUid: uid, studentName: clean(name, 80) || 'Student', activityId, ...progress, updatedAt: serverTimestamp() })
export const saveState = (uid, activityId, text) => setDoc(mine('activityStates', uid, activityId), { studentUid: uid, activityId, state: text, updatedAt: serverTimestamp() })
export const subscribeMyProgress = (uid, onChange) => onSnapshot(query(collection(db, 'activityProgress'), where('studentUid', '==', uid)),
  (snapshot) => onChange(Object.fromEntries(rows(snapshot).map((row) => [row.activityId, row]))), () => onChange({}))
export const listActivityProgress = async (activityId) => rows(await getDocs(query(collection(db, 'activityProgress'), where('activityId', '==', activityId))))
  .sort((a, b) => (b.bestScore ?? -1) - (a.bestScore ?? -1) || a.studentName.localeCompare(b.studentName))
