import { useCallback, useEffect, useState } from 'react'
import { Eye, EyeOff, FileText, Pencil, Search, Trash2, Upload } from 'lucide-react'
import { ConfirmDialog, Drawer, EmptyState, SkeletonRows } from '../components/admin/AdminUI'
import { formatSize, MAX_PAPER_BYTES, paperFileError } from '../activities/fileParts'
import { deleteTestPaper, listTestPapers, openTestPaper, saveTestPaper } from '../firebase/papers'
import { formatDay, todayISO } from './marks'
import { PAPER_KINDS } from './paperKinds'
import { SUBJECTS } from './subjects'

const emptyPaper = () => ({ title: '', subject: '', kind: 'question-paper', batch: '', testDate: todayISO(), notes: '', shared: false })

// Teachers upload test papers as PDFs. A paper is visible to teachers only until someone shares it with students.
export function PapersTab({ me, notify }) {
  const [papers, setPapers] = useState(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState('')
  const load = useCallback(() => listTestPapers().then((list) => { setPapers(list); setFailed(false) }).catch(() => { setPapers([]); setFailed(true) }), [])
  useEffect(() => { load() }, [load])
  const text = query.trim().toLowerCase()
  const shown = (papers || []).filter((paper) => !text || `${paper.title} ${paper.subject} ${paper.batch} ${paper.teacherName}`.toLowerCase().includes(text))
  const run = async (id, action, done, problem) => {
    setBusy(id)
    try { await action(); if (done) notify('success', done); return true } catch (error) { console.error(error); notify('error', problem); return false } finally { setBusy('') }
  }
  const toggle = async (paper) => {
    if (await run(paper.id, () => saveTestPaper(paper, { ...paper, shared: !paper.shared }, null, me), paper.shared ? 'Hidden from students.' : 'Shared. Students see it under My marks on their dashboard.', 'The paper could not be updated.')) load()
  }
  const remove = async () => { if (await run(removing.id, () => deleteTestPaper(removing), 'Test paper deleted.', 'The paper could not be deleted.')) { setRemoving(null); load() } }
  const add = <button type="button" className="adm-button adm-button-primary" onClick={() => setEditing({})}><Upload size={16} /> Upload test paper</button>
  return <section className="adm-panel tp-panel">
    <header className="adm-panel-head"><div><h2>Test papers</h2><p>Keep every test paper and mark scheme in one place. Only teachers see a paper until you share it with students.</p></div>{add}</header>
    {failed && <p className="adm-form-error" role="alert">The test papers couldn’t be loaded. Check your connection and that the latest Firestore rules are deployed, then reload.</p>}
    {papers?.length > 0 && <div className="adm-toolbar"><label className="adm-student-search"><Search size={15} /><span className="sr-only">Search test papers</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search paper, subject or batch" /></label></div>}
    {!papers ? <SkeletonRows count={3} /> : !shown.length ? !failed && <EmptyState icon={FileText} title={papers.length ? 'No papers match' : 'No test papers yet'} message={papers.length ? 'Try a different search.' : 'Upload a PDF and it is stored here for every teacher.'} />
      : <div className="adm-list">{shown.map((paper) => <article className="adm-row tp-file-row" key={paper.id}>
        <div className="adm-row-main"><span className="adm-avatar"><FileText size={16} /></span><div>
          <strong>{paper.title}</strong>
          <small>{[PAPER_KINDS[paper.kind], paper.subject, paper.batch, formatDay(paper.testDate), formatSize(paper.fileSize), paper.teacherName].filter(Boolean).join(' · ')}</small>
          {paper.notes && <small>{paper.notes}</small>}
          <span className={`tp-chip ${paper.shared ? 'tp-chip-green' : ''}`}>{paper.shared ? 'Shared with students' : 'Teachers only'}</span>
        </div></div>
        <div className="adm-row-actions">
          <button type="button" className="adm-button adm-button-ghost adm-button-small" disabled={busy === paper.id} onClick={() => run(paper.id, () => openTestPaper(paper), '', 'The PDF could not be opened. Check your connection and try again.')}>Open</button>
          <button type="button" className="adm-button adm-button-ghost adm-button-small" disabled={busy === paper.id} onClick={() => toggle(paper)}>{paper.shared ? <><EyeOff size={14} /> Hide</> : <><Eye size={14} /> Share</>}</button>
          <button type="button" className="adm-icon-button" onClick={() => setEditing({ paper })} aria-label={`Edit ${paper.title}`}><Pencil size={15} /></button>
          <button type="button" className="adm-icon-button" onClick={() => setRemoving(paper)} aria-label={`Delete ${paper.title}`}><Trash2 size={15} /></button>
        </div>
      </article>)}</div>}
    {editing && <PaperDrawer paper={editing.paper} me={me} onClose={() => setEditing(null)} onSaved={(message) => { setEditing(null); notify('success', message); load() }} />}
    <ConfirmDialog open={Boolean(removing)} title="Delete this test paper?" message={removing ? `This removes ${removing.title} and its PDF for every teacher and student.` : ''} busy={busy === removing?.id} onConfirm={remove} onCancel={() => setRemoving(null)} />
  </section>
}

function PaperDrawer({ paper, me, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ ...emptyPaper(), ...paper }))
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)
  const busy = progress !== null
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value })
  const pick = async (event) => {
    const chosen = event.target.files[0]
    setError(''); setFile(null)
    if (!chosen) return
    // Checked before reading, so a huge file is never loaded into memory.
    if (chosen.size > MAX_PAPER_BYTES) return setError(`This PDF is ${formatSize(chosen.size)}. The limit is ${formatSize(MAX_PAPER_BYTES)}: compress it and try again.`)
    const bytes = new Uint8Array(await chosen.arrayBuffer())
    const problem = paperFileError(bytes)
    if (problem) return setError(problem)
    setFile({ name: chosen.name, bytes })
    setForm((current) => ({ ...current, title: current.title || chosen.name.replace(/\.pdf$/i, '').slice(0, 120) }))
  }
  const submit = async (event) => {
    event.preventDefault()
    if (!paper && !file) return setError(error || 'Choose the test paper as a PDF file.')
    if (!form.title.trim() || !form.subject.trim() || !form.testDate) return setError('Add the paper’s name, subject and date.')
    setProgress(0); setError('')
    try { await saveTestPaper(paper, form, file, me, setProgress); onSaved(paper ? 'Test paper updated.' : 'Test paper uploaded.') } catch (problem) {
      console.error(problem)
      setProgress(null); setError('The paper could not be saved. Check your connection and that the latest Firestore rules are deployed, then try again.')
    }
  }
  return <Drawer open title={paper ? 'Edit test paper' : 'Upload a test paper'} subtitle={`PDF, up to ${formatSize(MAX_PAPER_BYTES)}`} locked={busy} onClose={onClose}>
    <form className="adm-form" onSubmit={submit} noValidate>
      <div className="adm-form-body"><section className="adm-form-section">
        <label className="adm-field">{paper ? 'Replace the PDF (optional)' : 'PDF file'}<input type="file" accept="application/pdf,.pdf" onChange={pick} disabled={busy} /></label>
        {file ? <p className="adm-hint">{file.name} · {formatSize(file.bytes.length)}</p> : paper && <p className="adm-hint">Current file: {paper.fileName}</p>}
        <label className="adm-field">Name<input value={form.title} onChange={set('title')} placeholder="Functions · Unit test 1" maxLength={120} /></label>
        <div className="adm-form-row">
          <label className="adm-field">Type<select value={form.kind} onChange={set('kind')}>{Object.entries(PAPER_KINDS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label className="adm-field">Test date<input type="date" value={form.testDate} onChange={set('testDate')} /></label>
        </div>
        <label className="adm-field">Subject<input value={form.subject} onChange={set('subject')} list="tp-subjects-papers" maxLength={60} /></label>
        <datalist id="tp-subjects-papers">{SUBJECTS.map((item) => <option key={item} value={item} />)}</datalist>
        <label className="adm-field">Batch / group (optional)<input value={form.batch} onChange={set('batch')} placeholder="Grade 9 · Saturday batch" maxLength={80} /></label>
        <label className="adm-field">Notes (optional)<textarea rows={2} value={form.notes} onChange={set('notes')} maxLength={500} /></label>
        <label className="tp-toggle"><input type="checkbox" checked={form.shared} onChange={set('shared')} /><span>Share with all students now</span></label>
        <p className="adm-hint">Leave this off until the test is over. The batch is only a label: a shared paper is visible to every student account.</p>
      </section>{error && <p className="adm-form-error" role="alert">{error}</p>}</div>
      <footer className="adm-form-footer"><button type="button" className="adm-button adm-button-ghost" onClick={onClose} disabled={busy}>Cancel</button><button className="adm-button adm-button-primary" disabled={busy}>{busy ? file ? `Uploading… ${progress}%` : 'Saving…' : paper ? 'Save' : 'Upload'}</button></footer>
    </form>
  </Drawer>
}
