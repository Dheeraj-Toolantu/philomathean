import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, CloudOff, RotateCcw } from 'lucide-react'
import { addPlay, addScore, buildActivityPage, hasSavedState, MAX_STATE_CHARS, readMessage, readState, SANDBOX } from '../activities/bridge'
import { loadActivity, loadMyActivity, saveProgress, saveState } from '../firebase/activities'
import { ensureStudentProfile } from '../firebase/student'
import { loginUrl, useSession } from '../student/session'
import '../student/student.css'
import '../activities/activities.css'

// PDF.js is large, so it loads only when a PDF is opened.
const PdfViewer = lazy(() => import('../activities/PdfViewer'))

const SAVE_DELAY = 1500
const RETRY_DELAY = 10000

// Plays one activity at /activities/{id}. Visitors can play too; only student accounts have their progress saved.
export default function ActivityPage({ activityId }) {
  const { status, user, role } = useSession()
  const [view, setView] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const uid = user?.uid
  const userRef = useRef(user)
  useEffect(() => { userRef.current = user }, [user])
  useEffect(() => {
    // Wait for the sign-in check, so a student never starts without their saved progress.
    if (status === 'loading') return undefined
    let active = true
    const load = async () => {
      const student = role === 'student'
      const [activity, mine] = await Promise.all([loadActivity(activityId), student ? ensureStudentProfile(userRef.current).then(() => loadMyActivity(uid, activityId)) : null])
      if (active) setView(activity ? { status: 'ready', activity, mine, uid } : { status: 'missing' })
    }
    load().catch((error) => { console.error('Activity could not be loaded:', error); if (active) setView({ status: 'error' }) })
    return () => { active = false }
  }, [status, role, uid, activityId, attempt])
  useEffect(() => { document.title = `${view.activity?.title || 'Practice activity'} | Philomathean` }, [view.activity])

  // After signing in or out in another tab, wait for that account's own progress.
  if (view.status === 'loading' || (view.status === 'ready' && view.uid !== uid)) return <main className="st-page"><div className="st-dash-loading" aria-busy="true"><span className="st-spinner" /> Loading the activity…</div></main>
  if (view.status === 'missing') return <main className="st-page"><section className="st-empty-page"><h1>This activity isn’t available</h1><p>It may have been hidden or removed by the teacher.</p><a className="st-primary" href="/activities">See all activities</a></section></main>
  if (view.status === 'error') return <main className="st-page"><section className="st-empty-page"><h1>The activity couldn’t be opened</h1><p>Check your connection and try again.</p><button type="button" className="st-primary" onClick={() => { setView({ status: 'loading' }); setAttempt(attempt + 1) }}>Try again</button></section></main>
  return <Player key={`${activityId}-${uid || 'guest'}`} activity={view.activity} mine={view.mine} user={user} role={role} />
}

function Player({ activity, mine, user, role }) {
  const saving = Boolean(mine)
  const isPdf = activity.kind === 'pdf'
  const frame = useRef(null)
  const [run, setRun] = useState({ number: 0, state: mine?.state || readState('') })
  const [progress, setProgress] = useState(() => mine ? addPlay(mine.progress) : null)
  const [saveStatus, setSaveStatus] = useState('saved')
  // What still has to be written. Kept in a ref so saves can be bundled and flushed when the student leaves.
  const pending = useRef({ progress, state: null, timer: null })
  const uid = user?.uid
  const name = user?.displayName || user?.email || 'Student'

  const flush = useCallback(async function save() {
    const queue = pending.current
    clearTimeout(queue.timer); queue.timer = null
    const { progress: nextProgress, state: nextState } = queue
    if (!nextProgress && nextState === null) return
    queue.progress = null; queue.state = null
    try {
      await Promise.all([nextProgress && saveProgress(uid, name, activity.id, nextProgress), nextState !== null && saveState(uid, activity.id, nextState)])
      if (!queue.progress && queue.state === null) setSaveStatus('saved')
    } catch (error) {
      console.error('Progress could not be saved:', error)
      // Put it back unless something newer is already waiting, and try again shortly.
      queue.progress ??= nextProgress
      queue.state ??= nextState
      queue.timer ??= setTimeout(save, RETRY_DELAY)
      setSaveStatus('error')
    }
  }, [uid, name, activity.id])
  const queueSave = useCallback((change) => {
    Object.assign(pending.current, change)
    setSaveStatus('saving')
    pending.current.timer ??= setTimeout(flush, SAVE_DELAY)
  }, [flush])

  const progressRef = useRef(progress)
  const update = useCallback((next) => { progressRef.current = next; setProgress(next); queueSave({ progress: next }) }, [queueSave])

  useEffect(() => {
    if (!saving) return undefined
    const onMessage = (event) => {
      if (event.source !== frame.current?.contentWindow) return
      const message = readMessage(event.data)
      if (message?.type === 'score') update(addScore(progressRef.current, message.percent))
      if (message?.type === 'complete' && !progressRef.current.completed) update({ ...progressRef.current, completed: true })
      if (message?.type === 'state') {
        const text = JSON.stringify(message.state)
        if (text.length > MAX_STATE_CHARS) setSaveStatus('too-big')
        else queueSave({ state: text })
      }
    }
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('message', onMessage)
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onHide)
    pending.current.timer ??= setTimeout(flush, 0) // records that the student opened the activity
    return () => { window.removeEventListener('message', onMessage); window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', onHide); flush() }
  }, [saving, update, queueSave, flush])

  const page = useMemo(() => isPdf ? '' : buildActivityPage(activity.html, run.state), [isPdf, activity.html, run])
  const restart = () => {
    if (!window.confirm(saving ? 'Start this activity from the beginning? Your best score is kept.' : 'Start this activity from the beginning?')) return
    const empty = readState('')
    if (saving) queueSave({ state: JSON.stringify(empty) })
    setRun({ number: run.number + 1, state: empty })
  }
  // Saves the last few seconds of play before leaving the page (at most 2 seconds' wait on a slow connection).
  const leave = async (event) => {
    if (!saving || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    const wait = (time) => new Promise((resolve) => setTimeout(resolve, time))
    await wait(100) // lets the activity report its latest change
    await Promise.race([flush(), wait(2000)])
    window.location.assign('/activities')
  }
  return <main className="st-page act-player">
    <header className="act-bar">
      <a className="act-back" href="/activities" onClick={leave}><ArrowLeft size={16} /> Activities</a>
      <h1 title={activity.title}>{activity.title}</h1>
      <span className="act-status" role="status">{saving ? <>
        {saveStatus === 'error' ? <><CloudOff size={15} /> Not saved yet. Retrying…</> : saveStatus === 'too-big' ? <><CloudOff size={15} /> Too much to save</> : saveStatus === 'saving' ? 'Saving…' : <><CheckCircle2 size={15} /> {run.number === 0 && hasSavedState(run.state) ? 'Progress saved' : 'Saving is on'}</>}
        {progress.bestScore != null && ` · Best ${progress.bestScore}%`}
      </> : role ? 'Teacher preview: progress isn’t saved' : <>{isPdf ? 'Viewing' : 'Playing'} as a guest. <a href={loginUrl(window.location.pathname)}>Log in to save progress</a></>}</span>
      {saving && !progress.completed && <button type="button" onClick={() => update({ ...progress, completed: true })}><CheckCircle2 size={15} /> I’ve finished</button>}
      {!isPdf && <button type="button" onClick={restart}><RotateCcw size={15} /> Start again</button>}
    </header>
    {isPdf ? <Suspense fallback={<div className="st-dash-loading"><span className="st-spinner" /> Opening the PDF…</div>}><PdfViewer bytes={activity.bytes} name={activity.title} /></Suspense>
      : <iframe key={run.number} ref={frame} className="act-frame" title={activity.title} srcDoc={page} sandbox={SANDBOX} allow="fullscreen; autoplay; clipboard-write" />}
  </main>
}
