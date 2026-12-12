import { useCallback, useEffect, useState } from 'react'
import { BellRing, ImagePlus, Megaphone, Pencil, Plus, Send, Smartphone, Trash2, X } from 'lucide-react'
import { countPushDevices, deleteAnnouncement, listAnnouncements, saveAnnouncement, sendAnnouncementPush } from '../../firebase/announcements'
import { ANNOUNCEMENT_KINDS, AUDIENCES, LIMITS, audienceLabel, isExpired, kindLabel, validateAnnouncement } from '../../firebase/announcementRules'
import { ConfirmDialog, Drawer, EmptyState, SkeletonRows } from './AdminUI'

const MAX_IMAGE = 5 * 1024 * 1024
const empty = { title: '', body: '', kind: 'announcement', audience: 'all', linkUrl: '', linkLabel: '', popup: false, push: true, expiresOn: '', published: true }
const when = (value) => {
  const time = value?.toMillis?.() || (value?.seconds ? value.seconds * 1000 : 0)
  return time ? new Date(time).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'just now'
}
const pushText = (item) => {
  if (item.pushResult?.sent != null) return `Notified ${item.pushResult.sent} ${item.pushResult.sent === 1 ? 'device' : 'devices'}`
  if (item.pushResult?.error) return 'Notification not sent'
  return item.push ? 'Notification pending' : 'In app only'
}
// What went wrong with a phone notification, in words an administrator can act on.
const pushError = (error) => {
  const code = String(error?.code || '')
  if (code.includes('not-found') || code.includes('unavailable') || code.includes('internal')) return 'The notification service isn’t set up yet: deploy the Cloud Functions (README → “Announcements & notifications”). The announcement is in the app inbox anyway.'
  if (code.includes('failed-precondition')) return error.message
  return 'The phone notification could not be sent. The announcement is still in the app inbox.'
}

function AnnouncementForm({ user, editing, onSaved, onCancel, onBusyChange }) {
  const [values, setValues] = useState(editing ? { ...empty, ...editing, push: editing.push && !editing.pushSentAt } : empty)
  const [image, setImage] = useState(undefined)
  const [preview, setPreview] = useState(editing?.imageUrl || '')
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState('')
  const change = (field, value) => { setValues((current) => ({ ...current, [field]: value })); setErrors((current) => current[field] ? { ...current, [field]: undefined } : current) }
  const setWorking = (working) => { setBusy(working); onBusyChange?.(Boolean(working)) }
  useEffect(() => () => { if (preview.startsWith('blob:')) URL.revokeObjectURL(preview) }, [preview])

  const pickImage = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > MAX_IMAGE) return setErrors((current) => ({ ...current, image: 'Use a PNG, JPG or WebP picture up to 5 MB.' }))
    setImage(file)
    setPreview(URL.createObjectURL(file))
    setErrors((current) => ({ ...current, image: undefined }))
  }
  const removeImage = () => { setImage(null); setPreview('') }

  const submit = async (event) => {
    event.preventDefault()
    const nextErrors = validateAnnouncement(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setWorking('save')
    let id
    try {
      id = await saveAnnouncement({ id: editing?.id, values, image, previous: editing, uid: user.uid })
    } catch {
      setErrors({ form: 'The announcement could not be saved. Check your connection and try again.' })
      return setWorking('')
    }
    if (!(values.push && values.published)) { setWorking(''); return onSaved(editing ? 'Announcement updated.' : 'Announcement published in the app.') }
    setWorking('push')
    try {
      const result = await sendAnnouncementPush(id)
      onSaved(`Published, and a notification went to ${result.sent} ${result.sent === 1 ? 'device' : 'devices'}.`)
    } catch (error) {
      onSaved(`Published in the app. ${pushError(error)}`, 'warning')
    } finally { setWorking('') }
  }

  const count = (field) => <span className="adm-hint adm-count">{String(values[field] || '').length}/{LIMITS[field]}</span>
  return <form className="adm-form" onSubmit={submit} noValidate>
    <div className="adm-form-body">
      <section className="adm-form-section">
        <h3>Message</h3>
        <div className="adm-form-row">
          <label className="adm-field">Type<select value={values.kind} onChange={(event) => change('kind', event.target.value)}>{ANNOUNCEMENT_KINDS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="adm-field">Who sees it<select value={values.audience} onChange={(event) => change('audience', event.target.value)}>{AUDIENCES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        </div>
        <label className="adm-field">Title<input value={values.title} maxLength={LIMITS.title} onChange={(event) => change('title', event.target.value)} aria-invalid={Boolean(errors.title)} placeholder="e.g. May/June 2026 papers are now in the app" />{errors.title ? <small>{errors.title}</small> : count('title')}</label>
        <label className="adm-field">Message<textarea rows={5} value={values.body} maxLength={LIMITS.body} onChange={(event) => change('body', event.target.value)} aria-invalid={Boolean(errors.body)} placeholder="What students should know. The first lines also appear in the phone notification." />{errors.body ? <small>{errors.body}</small> : count('body')}</label>
        <div className="adm-field">Picture (optional, great for offers)
          {preview ? <div className="adm-question-image"><img src={preview} alt="Announcement picture preview" /><button type="button" className="adm-icon-button adm-icon-danger" onClick={removeImage} aria-label="Remove picture"><X size={16} /></button></div>
            : <label className="adm-dropzone adm-dropzone-compact"><ImagePlus size={20} /><b>Add a picture</b><span className="adm-hint">PNG, JPG or WebP · up to 5 MB · wide pictures look best</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={pickImage} className="sr-only" /></label>}
          {errors.image && <small>{errors.image}</small>}
        </div>
      </section>

      <section className="adm-form-section">
        <h3>Button (optional)</h3>
        <div className="adm-form-row adm-form-row-top">
          <label className="adm-field">Button text<input value={values.linkLabel} maxLength={LIMITS.linkLabel} onChange={(event) => change('linkLabel', event.target.value)} aria-invalid={Boolean(errors.linkLabel)} placeholder="e.g. Enrol now" />{errors.linkLabel && <small>{errors.linkLabel}</small>}</label>
          <label className="adm-field">Opens this link<input value={values.linkUrl} onChange={(event) => change('linkUrl', event.target.value)} aria-invalid={Boolean(errors.linkUrl)} placeholder="https://… or tel:+91…" inputMode="url" />{errors.linkUrl && <small>{errors.linkUrl}</small>}</label>
        </div>
      </section>

      <section className="adm-form-section">
        <h3>Delivery</h3>
        <label className="adm-switch"><input type="checkbox" checked={values.published !== false} onChange={(event) => change('published', event.target.checked)} /><span aria-hidden="true" /><div><b>Show in the app</b><small>Turn off to keep it as a draft</small></div></label>
        <label className="adm-switch"><input type="checkbox" checked={values.push} onChange={(event) => change('push', event.target.checked)} /><span aria-hidden="true" /><div><b>{editing?.pushSentAt ? 'Send the phone notification again' : 'Send a phone notification'}</b><small>{editing?.pushSentAt ? `Already sent ${when(editing.pushSentAt)}` : 'Reaches phones and tablets that allowed notifications, even when the app is closed'}</small></div></label>
        <label className="adm-switch"><input type="checkbox" checked={values.popup} onChange={(event) => change('popup', event.target.checked)} /><span aria-hidden="true" /><div><b>Pop up when the app opens</b><small>For important news: shown once to each student</small></div></label>
        <label className="adm-field">Show until (optional)<input type="date" value={values.expiresOn} onChange={(event) => change('expiresOn', event.target.value)} aria-invalid={Boolean(errors.expiresOn)} />{errors.expiresOn ? <small>{errors.expiresOn}</small> : <span className="adm-hint">After this day it disappears from the app. Leave empty to keep it.</span>}</label>
      </section>
      {errors.form && <p className="adm-form-error" role="alert">{errors.form}</p>}
    </div>
    <footer className="adm-form-footer">
      <button type="button" className="adm-button adm-button-ghost" onClick={onCancel} disabled={Boolean(busy)}>Cancel</button>
      <button className="adm-button adm-button-primary" disabled={Boolean(busy)}>
        {busy === 'save' ? 'Saving…' : busy === 'push' ? 'Sending notification…' : !values.published ? 'Save draft' : values.push ? <><Send size={16} /> Publish & notify</> : editing ? 'Save changes' : 'Publish'}
      </button>
    </footer>
  </form>
}

export default function AnnouncementsManager({ user, notify }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState(false)
  const [devices, setDevices] = useState(null)
  const [drawer, setDrawer] = useState(null)
  const [drawerBusy, setDrawerBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [token, setToken] = useState(0)
  const reload = () => setToken((value) => value + 1)
  const closeDrawer = useCallback(() => setDrawer(null), [])

  useEffect(() => {
    let active = true
    listAnnouncements().then((list) => { if (active) { setItems(list); setError(false) } }).catch(() => { if (active) setError(true) })
    countPushDevices().then((count) => { if (active) setDevices(count) }).catch(() => {})
    return () => { active = false }
  }, [token])

  const saved = (message, tone = 'success') => { setDrawer(null); reload(); notify(tone === 'warning' ? 'info' : 'success', message) }
  const remove = async () => {
    setDeleting(true)
    try { await deleteAnnouncement(confirm); setConfirm(null); reload(); notify('success', 'Announcement deleted from the app.') } catch { notify('error', 'The announcement could not be deleted.') } finally { setDeleting(false) }
  }

  return <section className="adm-panel">
    <header className="adm-panel-head">
      <div><h2>Announcements</h2><p>Announcements, updates and offers for the Past Papers app: shown in its inbox, optionally as a pop-up and a phone notification.{devices != null && <> <b><Smartphone size={13} /> {devices} {devices === 1 ? 'device has' : 'devices have'} notifications on.</b></>}</p></div>
      <button type="button" className="adm-button adm-button-primary" onClick={() => setDrawer({ item: null })}><Plus size={17} /> New announcement</button>
    </header>

    {error ? <EmptyState icon={Megaphone} title="Announcements could not be loaded" message="Check your internet connection and try again. If this is the first time, deploy the latest Firestore rules." action={<button type="button" className="adm-button adm-button-ghost" onClick={reload}>Try again</button>} />
      : !items ? <SkeletonRows count={4} />
        : !items.length ? <EmptyState icon={Megaphone} title="No announcements yet" message="Tell students about new papers, timetable changes or a special offer. They’ll see it in the app." action={<button type="button" className="adm-button adm-button-primary" onClick={() => setDrawer({ item: null })}><Plus size={17} /> New announcement</button>} />
          : <div className="adm-list">
            <div className="adm-list-head adm-result-grid" aria-hidden="true"><span>Message</span><span>Audience</span><span>Status</span><span /></div>
            {items.map((item) => <article className="adm-row adm-result-grid" key={item.id}>
              <div className="adm-row-main">
                {item.imageUrl ? <img className="adm-avatar adm-announce-thumb" src={item.imageUrl} alt="" /> : <span className="adm-avatar">{item.kind === 'offer' ? <Megaphone size={16} /> : <BellRing size={16} />}</span>}
                <div><strong>{item.title}</strong><small title={item.body}>{kindLabel(item.kind)} · {when(item.createdAt)} · {pushText(item)}</small></div>
              </div>
              <span className="adm-score adm-announce-audience">{audienceLabel(item.audience)}</span>
              <div className="adm-badges">
                {item.published === false ? <span className="adm-badge adm-badge-hidden">Draft</span> : isExpired(item) ? <span className="adm-badge adm-badge-hidden">Ended</span> : <span className="adm-badge adm-badge-free">Live</span>}
                {item.popup && <span className="adm-badge adm-badge-order">Pop-up</span>}
              </div>
              <div className="adm-row-actions">
                <button type="button" className="adm-icon-button" onClick={() => setDrawer({ item })} aria-label={`Edit ${item.title}`} title="Edit"><Pencil size={16} /></button>
                <button type="button" className="adm-icon-button adm-icon-danger" onClick={() => setConfirm(item)} aria-label={`Delete ${item.title}`} title="Delete"><Trash2 size={16} /></button>
              </div>
            </article>)}
          </div>}

    <Drawer open={Boolean(drawer)} title={drawer?.item ? 'Edit announcement' : 'New announcement'} subtitle="Students see this in the Past Papers app." locked={drawerBusy} onClose={closeDrawer}>
      {drawer && <AnnouncementForm key={drawer.item?.id || 'new'} user={user} editing={drawer.item} onSaved={saved} onCancel={closeDrawer} onBusyChange={setDrawerBusy} />}
    </Drawer>
    <ConfirmDialog open={Boolean(confirm)} title="Delete this announcement?" message={confirm ? `“${confirm.title}” will disappear from the app. Notifications already delivered stay on phones.` : ''} busy={deleting} onConfirm={remove} onCancel={() => setConfirm(null)} />
  </section>
}
