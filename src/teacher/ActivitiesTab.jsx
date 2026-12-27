import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff, Gamepad2, Link2, MessageCircle, Pencil, Play, Plus, Trash2, Users } from 'lucide-react'
import { ConfirmDialog, Drawer, EmptyState, SkeletonRows } from '../components/admin/AdminUI'
import { activityFileError, activityShareUrl, activityUrl, SCORE_PROMPT } from '../activities/bridge'
import { formatSize, MAX_ACTIVITY_BYTES } from '../activities/fileParts'
import { deleteActivity, listActivities, listActivityProgress, saveActivity } from '../firebase/activities'
import { SUBJECTS } from './subjects'

const emptyActivity = () => ({ title: '', subject: '', topic: '', description: '', published: true })

function CopyButton({ text, label, children, className = 'adm-icon-button' }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { window.prompt(label, text) } }
  return <button type="button" className={className} onClick={copy} aria-label={label} title={copied ? 'Copied' : label}>{copied ? <Check size={15} /> : children}</button>
}

// Teachers host interactive pages (such as games made with Claude). Published ones are open to everyone at /activities.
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
  const toggle = (activity) => run(activity, () => saveActivity(activity, { ...activity, published: !activity.published }, null, me), activity.published ? 'Hidden from students and visitors.' : 'Published. Anyone with the link can play.', 'The activity could not be updated.')
  const remove = async () => { if (await run(removing, () => deleteActivity(removing), 'Activity deleted.', 'The activity could not be deleted.')) setRemoving(null) }
  return <section className="adm-panel tp-panel">
    <header className="adm-panel-head"><div><h2>Practice activities</h2><p>Host the games and interactive lessons you make with Claude. Anyone can play at <a href="/activities" target="_blank" rel="noreferrer">/activities</a>; students who log in keep their progress.</p></div><button type="button" className="adm-button adm-button-primary" onClick={() => setEditing({})}><Plus size={16} /> Add activity</button></header>
    {failed && <p className="adm-form-error" role="alert">The activities couldn’t be loaded. Check your connection and that the latest Firestore rules are deployed, then reload.</p>}
    {!activities ? <SkeletonRows count={3} /> : !activities.length ? !failed && <EmptyState icon={Gamepad2} title="No activities yet" message="Download an artifact from Claude as an HTML file and add it here." />
      : <div className="adm-list">{activities.map((activity) => <article className="adm-row tp-file-row" key={activity.id}>
        <div className="adm-row-main"><span className="adm-avatar"><Gamepad2 size={16} /></span><div>
          <strong>{activity.title}</strong>
          <small>{[activity.subject, activity.topic, activity.teacherName].filter(Boolean).join(' · ')}</small>
          <span className={`tp-chip ${activity.published ? 'tp-chip-green' : ''}`}>{activity.published ? 'Open to everyone' : 'Hidden'}</span>
        </div></div>
        <div className="adm-row-actions">
          <a className="adm-button adm-button-ghost adm-button-small" href={activityUrl(activity.id)} target="_blank" rel="noreferrer"><Play size={14} /> Play</a>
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

function ActivityDrawer({ activity, me, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ ...emptyActivity(), ...activity }))
  const [html, setHtml] = useState('')
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)
  const busy = progress !== null
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value })
  const choose = (text, name) => {
    setHtml(text); setFileName(name); setError(text.trim() ? activityFileError(text) : '')
    const title = new DOMParser().parseFromString(text, 'text/html').title.trim()
    if (title) setForm((current) => ({ ...current, title: current.title || title.slice(0, 120) }))
  }
  const pick = async (event) => {
    const chosen = event.target.files[0]
    if (!chosen) return choose('', '')
    if (chosen.size > MAX_ACTIVITY_BYTES) { choose('', ''); return setError(`This file is ${formatSize(chosen.size)}. The limit is ${formatSize(MAX_ACTIVITY_BYTES)}: use fewer or smaller pictures.`) }
    choose(await chosen.text(), chosen.name)
  }
  const submit = async (event) => {
    event.preventDefault()
    const problem = (!activity || html.trim()) && activityFileError(html)
    if (problem) return setError(problem)
    if (!form.title.trim() || !form.subject.trim()) return setError('Add a title and subject.')
    setProgress(0); setError('')
    try { await saveActivity(activity, form, html.trim() ? html : null, me, setProgress); onSaved(activity ? 'Activity updated.' : form.published ? 'Activity published. Share its link with your students.' : 'Activity saved. Publish it when it is ready.') } catch (failure) {
      console.error(failure)
      setProgress(null); setError('The activity could not be saved. Check your connection and that the latest Firestore rules are deployed, then try again.')
    }
  }
  return <Drawer open title={activity ? 'Edit activity' : 'Add a practice activity'} subtitle="A game or interactive lesson as one HTML page" locked={busy} onClose={onClose}>
    <form className="adm-form" onSubmit={submit} noValidate>
      <div className="adm-form-body"><section className="adm-form-section">
        <label className="adm-field">{activity ? 'Replace the HTML file (optional)' : 'HTML file'}<input type="file" accept=".html,.htm,text/html" onChange={pick} disabled={busy} /></label>
        <p className="adm-hint">In Claude, open the artifact and download it as an HTML file, or copy its code and paste it below.</p>
        <label className="adm-field">…or paste the code<textarea rows={3} value={fileName ? '' : html} onChange={(event) => choose(event.target.value, '')} placeholder={fileName ? `Using ${fileName}` : '<!DOCTYPE html>…'} disabled={busy || Boolean(fileName)} spellCheck={false} /></label>
        <label className="adm-field">Title<input value={form.title} onChange={set('title')} placeholder="Function Quest" maxLength={120} /></label>
        <div className="adm-form-row">
          <label className="adm-field">Subject<input value={form.subject} onChange={set('subject')} list="tp-subjects-activities" maxLength={60} /></label>
          <label className="adm-field">Topic (optional)<input value={form.topic} onChange={set('topic')} placeholder="Functions" maxLength={80} /></label>
        </div>
        <datalist id="tp-subjects-activities">{SUBJECTS.map((item) => <option key={item} value={item} />)}</datalist>
        <label className="adm-field">What students practise (optional)<textarea rows={2} value={form.description} onChange={set('description')} maxLength={500} /></label>
        <label className="tp-toggle"><input type="checkbox" checked={form.published} onChange={set('published')} /><span>Open to everyone</span></label>
      </section>
      <section className="adm-form-section"><h3>Progress and scores</h3>
        <p className="adm-hint">Anything the activity saves in the browser (levels, stars, points) is kept in the student’s account automatically. To see scores here too, paste this into Claude where you made the activity, then upload the new file:</p>
        <p className="tp-notice">{SCORE_PROMPT}</p>
        <CopyButton text={SCORE_PROMPT} label="Copy the instruction for Claude" className="adm-button adm-button-ghost adm-button-small"><Copy size={14} /> Copy</CopyButton>
      </section>{error && <p className="adm-form-error" role="alert">{error}</p>}</div>
      <footer className="adm-form-footer"><button type="button" className="adm-button adm-button-ghost" onClick={onClose} disabled={busy}>Cancel</button><button className="adm-button adm-button-primary" disabled={busy}>{busy ? 'Saving…' : activity ? 'Save' : form.published ? 'Publish' : 'Save'}</button></footer>
    </form>
  </Drawer>
}

function ProgressDrawer({ activity, onClose }) {
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => { listActivityProgress(activity.id).then(setRows).catch(() => setFailed(true)) }, [activity.id])
  return <Drawer open wide title={activity.title} subtitle="Students who played while logged in" onClose={onClose}>
    <div className="adm-form-body">{failed ? <p className="adm-form-error" role="alert">Progress couldn’t be loaded. Check your connection and try again.</p> : !rows ? <SkeletonRows count={3} />
      : !rows.length ? <EmptyState icon={Users} title="No students yet" message="Share the link with your students and ask them to log in before playing. Visitors aren’t listed." />
      : <div className="pc-table-wrap"><table className="pc-table"><thead><tr><th>Student</th><th>Times opened</th><th>Best score</th><th>Last score</th><th>Status</th><th>Last played</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}><td>{row.studentName}</td><td>{row.plays}</td><td>{row.bestScore == null ? '—' : `${row.bestScore}%`}</td><td>{row.lastScore == null ? '—' : `${row.lastScore}%`}</td><td>{row.completed ? <span className="tp-chip tp-chip-green">Finished</span> : <span className="tp-chip tp-chip-amber">In progress</span>}</td><td>{row.updatedAt?.toDate?.().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) || '—'}</td></tr>)}</tbody></table></div>}</div>
  </Drawer>
}
