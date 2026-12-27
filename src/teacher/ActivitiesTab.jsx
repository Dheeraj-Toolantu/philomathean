import { useCallback, useEffect, useState } from 'react'
import { Check, Eye, EyeOff, FileText, Gamepad2, Link2, MessageCircle, Pencil, Play, Plus, Trash2, Users } from 'lucide-react'
import { ConfirmDialog, Drawer, EmptyState, SkeletonRows } from '../components/admin/AdminUI'
import { activityFileError, activityShareUrl, activityUrl } from '../activities/bridge'
import { formatSize, isPdf, MAX_ACTIVITY_BYTES, MAX_PAPER_BYTES } from '../activities/fileParts'
import { deleteActivity, listActivities, listActivityProgress, saveActivity } from '../firebase/activities'
import { SUBJECTS } from './subjects'

function CopyButton({ text, label, children }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { window.prompt(label, text) } }
  return <button type="button" className="adm-icon-button" onClick={copy} aria-label={label} title={copied ? 'Copied' : label}>{copied ? <Check size={15} /> : children}</button>
}

// Teachers host PDFs and interactive pages (such as games made with Claude). Published ones are open to everyone at /activities.
export function ActivitiesTab({ me, notify }) {
  const [activities, setActivities] = useState(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [busy, setBusy] = useState('')
  const load = useCallback(() => listActivities().then((list) => { setActivities(list); setFailed(false) }).catch(() => { setActivities([]); setFailed(true) }), [])
  useEffect(() => { load() }, [load])
  const run = async (activity, action, done, problem) => {
    setBusy(activity.id)
    try { await action(); notify('success', done); load(); return true } catch (error) { console.error(error); notify('error', problem); return false } finally { setBusy('') }
  }
  const toggle = (activity) => run(activity, () => saveActivity(activity, { ...activity, published: !activity.published }, null, me), activity.published ? 'Hidden from students and visitors.' : 'Published. Anyone with the link can open it.', 'The activity could not be updated.')
  const remove = async () => { if (await run(removing, () => deleteActivity(removing), 'Activity deleted.', 'The activity could not be deleted.')) setRemoving(null) }
  return <section className="adm-panel tp-panel">
    <header className="adm-panel-head"><div><h2>Practice activities</h2><p>Share PDFs and the games you make with Claude. Anyone can open them at <a href="/activities" target="_blank" rel="noreferrer">/activities</a>; students who log in keep their progress.</p></div><button type="button" className="adm-button adm-button-primary" onClick={() => setEditing({})}><Plus size={16} /> Add activity</button></header>
    {failed && <p className="adm-form-error" role="alert">The activities couldn’t be loaded. Check your connection and that the latest Firestore rules are deployed, then reload.</p>}
    {!activities ? <SkeletonRows count={3} /> : !activities.length ? !failed && <EmptyState icon={Gamepad2} title="No activities yet" message="Add a PDF, or a game downloaded from Claude as an HTML file." />
      : <div className="adm-list">{activities.map((activity) => <article className="adm-row tp-file-row" key={activity.id}>
        <div className="adm-row-main"><span className="adm-avatar">{activity.kind === 'pdf' ? <FileText size={16} /> : <Gamepad2 size={16} />}</span><div>
          <strong>{activity.title}</strong>
          <small>{[activity.kind === 'pdf' ? 'PDF' : 'Game', activity.subject, activity.topic !== activity.title && activity.topic, activity.teacherName].filter(Boolean).join(' · ')}</small>
          <span className={`tp-chip ${activity.published ? 'tp-chip-green' : ''}`}>{activity.published ? 'Open to everyone' : 'Hidden'}</span>
        </div></div>
        <div className="adm-row-actions">
          <a className="adm-button adm-button-ghost adm-button-small" href={activityUrl(activity.id)} target="_blank" rel="noreferrer">{activity.kind === 'pdf' ? 'Open' : <><Play size={14} /> Play</>}</a>
          <button type="button" className="adm-button adm-button-ghost adm-button-small" onClick={() => setViewing(activity)}><Users size={14} /> Progress</button>
          {activity.published && <><a className="adm-icon-button" href={activityShareUrl(activity, window.location.origin)} target="_blank" rel="noopener noreferrer" aria-label={`Share ${activity.title} on WhatsApp`} title="Share on WhatsApp"><MessageCircle size={15} /></a>
            <CopyButton text={activityUrl(activity.id, window.location.origin)} label={`Copy the link to ${activity.title}`}><Link2 size={15} /></CopyButton></>}
          <button type="button" className="adm-icon-button" disabled={busy === activity.id} onClick={() => toggle(activity)} aria-label={`${activity.published ? 'Hide' : 'Publish'} ${activity.title}`} title={activity.published ? 'Hide' : 'Publish'}>{activity.published ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          <button type="button" className="adm-icon-button" onClick={() => setEditing({ activity })} aria-label={`Edit ${activity.title}`}><Pencil size={15} /></button>
          <button type="button" className="adm-icon-button" onClick={() => setRemoving(activity)} aria-label={`Delete ${activity.title}`}><Trash2 size={15} /></button>
        </div>
      </article>)}</div>}
    {editing && <ActivityDrawer activity={editing.activity} me={me} onClose={() => setEditing(null)} onSaved={(message) => { setEditing(null); notify('success', message); load() }} />}
    {viewing && <ProgressDrawer activity={viewing} onClose={() => setViewing(null)} />}
    <ConfirmDialog open={Boolean(removing)} title="Delete this activity?" message={removing ? `${removing.title} will stop working for everyone, including anyone who has its link. To take it down for a while, hide it instead.` : ''} busy={busy === removing?.id} onConfirm={remove} onCancel={() => setRemoving(null)} />
  </section>
}

// Three things to fill in: the file, the subject and the topic. The topic is also the activity's name on the website.
function ActivityDrawer({ activity, me, onClose, onSaved }) {
  const [subject, setSubject] = useState(activity?.subject || '')
  const [topic, setTopic] = useState(activity?.topic || activity?.title || '')
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)
  const busy = progress !== null
  const pick = async (event) => {
    const chosen = event.target.files[0]
    setFile(null); setError('')
    if (!chosen) return
    // Checked before reading, so a huge file is never loaded into memory.
    if (chosen.size > MAX_PAPER_BYTES) return setError(`This file is ${formatSize(chosen.size)}. The limit is ${formatSize(MAX_PAPER_BYTES)} for a PDF.`)
    const bytes = new Uint8Array(await chosen.arrayBuffer())
    const kind = isPdf(bytes) ? 'pdf' : 'html'
    const problem = kind === 'html' && activityFileError(new TextDecoder().decode(bytes))
    if (problem) return setError(problem)
    setFile({ kind, bytes })
  }
  const submit = async (event) => {
    event.preventDefault()
    if (!activity && !file) return setError(error || 'Choose a PDF or HTML file.')
    if (!subject.trim() || !topic.trim()) return setError('Add the subject and topic.')
    setProgress(0); setError('')
    // An activity named before (such as “Function Quest”) keeps its name until the topic is changed.
    const title = activity && topic === activity.topic ? activity.title : topic
    try { await saveActivity(activity, { title, subject, topic, published: activity?.published ?? true }, file, me, setProgress); onSaved(activity ? 'Activity updated.' : 'Activity published. Share its link with your students.') } catch (failure) {
      console.error(failure)
      setProgress(null); setError('The activity could not be saved. Check your connection and that the latest Firestore rules are deployed, then try again.')
    }
  }
  return <Drawer open title={activity ? 'Edit activity' : 'Add a practice activity'} subtitle="Anyone can open it as soon as it is published" locked={busy} onClose={onClose}>
    <form className="adm-form" onSubmit={submit} noValidate>
      <div className="adm-form-body"><section className="adm-form-section">
        <label className="adm-field">{activity ? 'Replace the file (optional)' : 'PDF or HTML file'}<input type="file" accept="application/pdf,.pdf,text/html,.html,.htm" onChange={pick} disabled={busy} /></label>
        <p className="adm-hint">{file ? `${file.kind === 'pdf' ? 'PDF' : 'Game / interactive page'} · ${formatSize(file.bytes.length)}` : `PDF up to ${formatSize(MAX_PAPER_BYTES)}, or a game downloaded from Claude as an HTML file up to ${formatSize(MAX_ACTIVITY_BYTES)}.`}</p>
        <label className="adm-field">Subject name<input value={subject} onChange={(event) => setSubject(event.target.value)} list="tp-subjects-activities" maxLength={60} /></label>
        <datalist id="tp-subjects-activities">{SUBJECTS.map((item) => <option key={item} value={item} />)}</datalist>
        <label className="adm-field">Topic name<input value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Functions" maxLength={80} /></label>
      </section>{error && <p className="adm-form-error" role="alert">{error}</p>}</div>
      <footer className="adm-form-footer"><button type="button" className="adm-button adm-button-ghost" onClick={onClose} disabled={busy}>Cancel</button><button className="adm-button adm-button-primary" disabled={busy}>{busy ? file ? `Uploading… ${progress}%` : 'Saving…' : activity ? 'Save' : 'Publish'}</button></footer>
    </form>
  </Drawer>
}

function ProgressDrawer({ activity, onClose }) {
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => { listActivityProgress(activity.id).then(setRows).catch(() => setFailed(true)) }, [activity.id])
  return <Drawer open wide title={activity.title} subtitle="Students who opened it while logged in" onClose={onClose}>
    <div className="adm-form-body">{failed ? <p className="adm-form-error" role="alert">Progress couldn’t be loaded. Check your connection and try again.</p> : !rows ? <SkeletonRows count={3} />
      : !rows.length ? <EmptyState icon={Users} title="No students yet" message="Share the link with your students and ask them to log in first. Visitors aren’t listed." />
      : <div className="pc-table-wrap"><table className="pc-table"><thead><tr><th>Student</th><th>Times opened</th><th>Best score</th><th>Last score</th><th>Status</th><th>Last opened</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}><td>{row.studentName}</td><td>{row.plays}</td><td>{row.bestScore == null ? '—' : `${row.bestScore}%`}</td><td>{row.lastScore == null ? '—' : `${row.lastScore}%`}</td><td>{row.completed ? <span className="tp-chip tp-chip-green">Finished</span> : <span className="tp-chip tp-chip-amber">In progress</span>}</td><td>{row.updatedAt?.toDate?.().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) || '—'}</td></tr>)}</tbody></table></div>}</div>
  </Drawer>
}
