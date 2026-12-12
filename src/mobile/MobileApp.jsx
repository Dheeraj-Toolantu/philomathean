import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { BookOpen, Download, UserRound } from 'lucide-react'
import { PATHWAYS } from '../components/site/paperInfo'
import { setsOf, useLibrary } from './library'
import { useAccount } from './hooks'
import { isNativeApp } from './platform'
import { PapersHome, SubjectPapers } from './PapersTab'
import SavedTab from './SavedTab'
import AccountTab from './AccountTab'
import DownloadSheet from './DownloadSheet'
import SignIn, { StudentsOnly } from './SignIn'

// The PDF viewer (with PDF.js) loads on first use, so the app opens fast.
const Viewer = lazy(() => import('./Viewer'))
const viewerFallback = <div className="mv-viewer"><div className="mv-state"><span className="mv-spinner" /></div></div>

const TABS = [
  ['papers', 'Papers', BookOpen],
  ['saved', 'Saved', Download],
  ['account', 'Account', UserRound],
]
const PATHWAY_KEY = 'mobile-pathway'

export default function MobileApp() {
  const { session, member } = useAccount()
  const library = useLibrary()
  const [tab, setTab] = useState('papers')
  const [pathway, setPathwayState] = useState(() => PATHWAYS.find((item) => item.id === localStorage.getItem(PATHWAY_KEY))?.id || 'IGCSE')
  const [subject, setSubject] = useState('')
  const [viewing, setViewing] = useState(null)
  const [sheet, setSheet] = useState(null)
  const main = useRef(null)
  const setPathway = (value) => { setPathwayState(value); localStorage.setItem(PATHWAY_KEY, value) }

  const open = useCallback((set, paper) => setViewing({ set, paper }), [])
  const openDownloads = useCallback((set) => setSheet(set), [])
  // Saved / recent entries are matched back to their paper set (for the Paper ⇄ Mark scheme ⇄ Solution switch);
  // offline, a saved paper still opens on its own.
  const openStored = (item) => {
    const id = item.paperId || item.id
    const set = item.subjectKey ? setsOf(library.papers, item.subjectKey).find((candidate) => candidate.papers.some((paper) => paper.id === id)) : null
    const paper = set?.papers.find((candidate) => candidate.id === id)
    if (set && paper) setViewing({ set, paper })
    else if (item.resourceId) setViewing({ set: null, paper: item })
  }

  // Android back button: close the viewer, then the sheet, then go back a screen, then leave the app.
  const back = useRef(() => false)
  useEffect(() => { back.current = () => {
    if (viewing) { setViewing(null); return true }
    if (sheet) { setSheet(null); return true }
    if (tab === 'papers' && subject) { setSubject(''); return true }
    if (tab !== 'papers') { setTab('papers'); return true }
    return false
  } })
  useEffect(() => {
    if (!isNativeApp) return undefined
    const handle = NativeApp.addListener('backButton', () => { if (!back.current()) NativeApp.minimizeApp() })
    return () => { handle.then((listener) => listener.remove()) }
  }, [])
  useEffect(() => { main.current?.scrollTo(0, 0) }, [tab, subject])
  // Warm up the viewer in the background so the first paper opens without waiting for it.
  useEffect(() => { const timer = setTimeout(() => import('./Viewer'), 1200); return () => clearTimeout(timer) }, [])

  if (session.status === 'loading') return <main className="ms-splash"><img src="./logo.png" alt="" width="84" height="84" /><span className="mv-spinner" /></main>
  if (session.status === 'signed-out' || !session.user) return <SignIn />
  if (session.role !== 'student') return <StudentsOnly email={session.user.email} />

  const firstName = (session.profile?.displayName || session.user.displayName || 'there').split(' ')[0]
  return <div className="m-app">
    <nav className="m-tabs" aria-label="Sections">
      <img className="m-tabs-logo" src="./logo.png" alt="" width="40" height="40" />
      {TABS.map(([id, label, Icon]) => <button key={id} type="button" className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => { if (id === tab && id === 'papers') setSubject(''); setTab(id) }}>
        <Icon size={23} /><span>{label}</span>
      </button>)}
    </nav>
    <main className="m-main" ref={main}>
      {tab === 'papers' && (subject
        ? <SubjectPapers key={subject} subjectKey={subject} member={member} onBack={() => setSubject('')} onOpen={open} onDownload={openDownloads} />
        : <PapersHome pathway={pathway} setPathway={setPathway} member={member} onSubject={setSubject} onOpen={open} onDownload={openDownloads} onOpenRecent={openStored} firstName={firstName} />)}
      {tab === 'saved' && <SavedTab member={member} onOpen={openStored} />}
      {tab === 'account' && <AccountTab session={session} />}
    </main>
    {sheet && <DownloadSheet set={sheet} member={member} onClose={() => setSheet(null)} />}
    {viewing && <Suspense fallback={viewerFallback}><Viewer key={viewing.paper.id} set={viewing.set} initial={viewing.paper} member={member} onClose={() => setViewing(null)} /></Suspense>}
  </div>
}
