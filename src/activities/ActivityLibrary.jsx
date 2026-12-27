import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Gamepad2, Search } from 'lucide-react'
import { listPublishedActivities, subscribeMyProgress } from '../firebase/activities'
import { activityUrl } from './bridge'
import './activities.css'

// Every published activity, with search and a subject filter. With `uid`, each card shows that student's progress.
export function ActivityLibrary({ uid }) {
  const [activities, setActivities] = useState(null)
  const [failed, setFailed] = useState(false)
  const [progress, setProgress] = useState({})
  const [subject, setSubject] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => { listPublishedActivities().then(setActivities).catch(() => setFailed(true)) }, [])
  useEffect(() => uid ? subscribeMyProgress(uid, setProgress) : undefined, [uid])
  if (failed) return <p className="st-muted-box" role="alert">The activities couldn’t be loaded. Check your connection and reload the page.</p>
  if (!activities) return <div className="st-dash-loading" aria-busy="true"><span className="st-spinner" /> Loading activities…</div>
  if (!activities.length) return <p className="st-muted-box">New activities are on their way. Please check back soon.</p>
  const subjects = [...new Set(activities.map((item) => item.subject))].sort()
  const text = query.trim().toLowerCase()
  const shown = activities.filter((item) => (!subject || item.subject === subject) && (!text || `${item.title} ${item.subject} ${item.topic} ${item.description}`.toLowerCase().includes(text)))
  return <>
    <div className="act-filters">
      <label className="act-search"><Search size={16} /><span className="sr-only">Search activities</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a topic" /></label>
      {subjects.length > 1 && <label><span className="sr-only">Subject</span><select value={subject} onChange={(event) => setSubject(event.target.value)}><option value="">All subjects</option>{subjects.map((item) => <option key={item}>{item}</option>)}</select></label>}
    </div>
    {!shown.length && <p className="st-muted-box">No activities match. Try a different search.</p>}
    <div className="st-course-grid">{shown.map((item) => {
      const mine = uid ? progress[item.id] : null
      return <a className="st-course-card" href={activityUrl(item.id)} key={item.id}>
        <div className="st-course-card-top"><span className="st-square st-square-lg"><Gamepad2 size={20} /></span>
          {mine && <span className={mine.completed ? 'st-pill st-pill-green' : 'st-pill st-pill-amber'}>{mine.completed ? <><CheckCircle2 size={12} /> {mine.bestScore == null ? 'Finished' : `Best ${mine.bestScore}%`}</> : 'In progress'}</span>}</div>
        <h3>{item.title}</h3>
        <p>{item.description || 'Interactive practice from your teachers.'}</p>
        <small className="act-subject">{[item.subject, item.topic].filter(Boolean).join(' · ')}</small>
        <span className="st-card-link">{mine ? mine.completed ? 'Play again' : 'Continue' : 'Play'} <ArrowRight size={15} /></span>
      </a>
    })}</div>
  </>
}
