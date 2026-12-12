import { useMemo, useState } from 'react'
import { FileCheck2, FileText, Lightbulb, Share2, Trash2, WifiOff } from 'lucide-react'
import { SESSION_LABELS } from '../components/site/paperInfo'
import { docInfo } from './library'
import { exportPaper, formatSize, removeAllSaved, removeSaved } from './files'
import { useSavedList } from './hooks'
import { isNativeApp } from './platform'

const ICONS = { 'question-paper': FileText, 'mark-scheme': FileCheck2, 'solved-question-paper': Lightbulb }

// Papers kept on the device: they open without internet.
export default function SavedTab({ member, onOpen }) {
  const saved = useSavedList()
  const [confirm, setConfirm] = useState(false)
  const items = useMemo(() => Object.values(saved || {}).sort((first, second) => second.savedAt - first.savedAt), [saved])
  const groups = useMemo(() => {
    const map = new Map()
    for (const item of items) {
      const key = item.subjectLabel || 'Other'
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(item)
    }
    return [...map.entries()]
  }, [items])
  const total = items.reduce((sum, item) => sum + (item.size || 0), 0)

  return <div className="mp-screen">
    <header className="mp-top">
      <h1>Saved</h1>
      <p className="mp-sub"><WifiOff size={15} /> {items.length ? `${items.length} ${items.length === 1 ? 'paper' : 'papers'} · ${formatSize(total)} · open without internet` : 'Papers you save open without internet'}</p>
    </header>
    {saved === null ? <div className="mp-subjects">{Array.from({ length: 3 }, (_, index) => <div key={index} className="mp-subject mv-skeleton" />)}</div>
      : !items.length ? <div className="mv-empty">
        <span className="mv-empty-icon"><WifiOff size={28} /></span>
        <h3>No saved papers yet</h3>
        <p>Tap the download button on any paper to keep it on this device. Great for revising on the go.</p>
      </div>
        : <>
          {groups.map(([subject, list]) => <section className="mp-section" key={subject}>
            <h2 className="mp-heading">{subject}<span>{list.length}</span></h2>
            <ul className="ms-saved">{list.map((item) => {
              const Icon = ICONS[item.kind] || FileText
              return <li key={item.id}>
                <button type="button" className="ms-saved-open" onClick={() => onOpen(item)}>
                  <span className={`mv-sheet-icon mp-doc-${docInfo(item.kind).slot}`}><Icon size={19} /></span>
                  <span className="mv-sheet-text">
                    <strong>{item.name} · {docInfo(item.kind).label}</strong>
                    <small>{[item.code, item.paperType === 'topic-wise' ? item.topic : [SESSION_LABELS[item.session] || item.session, item.year].filter(Boolean).join(' '), formatSize(item.size)].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
                {isNativeApp && <button type="button" className="mv-icon mv-icon-soft" onClick={() => exportPaper(item, null, member).catch(() => {})} aria-label={`Save ${item.name} to phone or share`}><Share2 size={18} /></button>}
                <button type="button" className="mv-icon mv-icon-soft" onClick={() => removeSaved(item.id)} aria-label={`Remove ${item.name} from this device`}><Trash2 size={18} /></button>
              </li>
            })}</ul>
          </section>)}
          <div className="ms-danger">
            {confirm ? <><p>Remove all {items.length} saved papers from this device?</p><div><button type="button" className="mv-button" onClick={() => setConfirm(false)}>Cancel</button><button type="button" className="mv-button mv-button-danger" onClick={() => { removeAllSaved(); setConfirm(false) }}>Remove all</button></div></>
              : <button type="button" className="mv-button mv-button-block" onClick={() => setConfirm(true)}><Trash2 size={17} /> Free up {formatSize(total)}</button>}
          </div>
        </>}
  </div>
}
