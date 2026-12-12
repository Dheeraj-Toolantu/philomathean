import { useState } from 'react'
import { Check, Download, FileCheck2, FileText, Lightbulb, Lock, Share2, X } from 'lucide-react'
import { DOCS } from './library'
import { canOpen, exportPaper, fileId, formatSize, savePaper } from './files'
import { useSavedList } from './hooks'
import { isNativeApp } from './platform'

const ICONS = { questionPaper: FileText, markScheme: FileCheck2, solvedQuestionPaper: Lightbulb }

// Bottom sheet (a centred card on tablets) to keep a paper's documents on the device or send them to another app.
export default function DownloadSheet({ set, member, onClose }) {
  const saved = useSavedList() || {}
  const [progress, setProgress] = useState({})
  const [error, setError] = useState('')
  const docs = DOCS.filter((doc) => set[doc.slot])
  const openable = docs.filter((doc) => canOpen(set[doc.slot], member))
  const unsaved = openable.filter((doc) => !saved[fileId(set[doc.slot])])

  const save = async (paper) => {
    setError('')
    setProgress((current) => ({ ...current, [paper.id]: 0.01 }))
    try { await savePaper(paper, set, member, (value) => setProgress((current) => ({ ...current, [paper.id]: Math.max(0.01, value) }))) }
    catch { setError('A download failed. Check your internet connection and try again.') }
    setProgress((current) => { const next = { ...current }; delete next[paper.id]; return next })
  }
  const saveAll = () => Promise.all(unsaved.map((doc) => save(set[doc.slot])))
  const share = async (paper) => {
    try { await exportPaper(paper, set, member) } catch (problem) { if (!/cancel/i.test(problem?.message || '')) setError('Couldn’t share this paper.') }
  }

  return <div className="mv-sheet-backdrop" role="presentation" onClick={onClose}>
    <section className="mv-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(event) => event.stopPropagation()}>
      <span className="mv-sheet-grip" aria-hidden="true" />
      <header className="mv-sheet-head">
        <div><h2 id="sheet-title">Download {set.name}</h2><p>{[set.subjectLabel, set.code, set.year].filter(Boolean).join(' · ')}</p></div>
        <button type="button" className="mv-icon" onClick={onClose} aria-label="Close"><X size={22} /></button>
      </header>
      <ul className="mv-sheet-list">
        {docs.map(({ slot, label }) => {
          const paper = set[slot]
          const Icon = ICONS[slot]
          const open = canOpen(paper, member)
          const item = saved[fileId(paper)]
          const busy = progress[paper.id]
          return <li key={slot}>
            <span className={`mv-sheet-icon mp-doc-${slot}`}><Icon size={20} /></span>
            <span className="mv-sheet-text"><strong>{label}</strong><small>{!open ? 'Gold members only' : item ? `Saved · ${formatSize(item.size)}` : busy ? `Downloading… ${Math.round(busy * 100)}%` : 'Not saved yet'}</small></span>
            {!open ? <Lock size={18} className="mv-muted-icon" />
              : <>
                {isNativeApp && item && <button type="button" className="mv-icon mv-icon-soft" onClick={() => share(paper)} aria-label={`Save ${label.toLowerCase()} to phone or share`}><Share2 size={18} /></button>}
                <button type="button" className={item ? 'mv-icon mv-icon-done' : 'mv-icon mv-icon-soft'} disabled={Boolean(item) || Boolean(busy)} onClick={() => save(paper)} aria-label={item ? `${label} saved` : `Save ${label.toLowerCase()}`}>
                  {busy ? <span className="mv-spinner mv-spinner-small" /> : item ? <Check size={19} /> : <Download size={19} />}
                </button>
              </>}
          </li>
        })}
      </ul>
      {error && <p className="ms-note ms-note-error" role="alert">{error}</p>}
      {openable.length < docs.length && <p className="mv-sheet-note"><Lock size={14} /> Solutions are for Gold members. You can ask for Gold in the Account tab.</p>}
      <button type="button" className="mv-button mv-button-primary mv-button-block" disabled={!unsaved.length} onClick={saveAll}>
        {unsaved.length ? <><Download size={18} /> Save {unsaved.length > 1 ? `all ${unsaved.length}` : 'it'} for offline</> : <><Check size={18} /> Everything you can open is saved</>}
      </button>
    </section>
  </div>
}
