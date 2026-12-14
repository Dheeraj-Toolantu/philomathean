import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { BookOpen, Download, LogIn, UserRound } from 'lucide-react'
import { PATHWAYS } from '../components/site/paperInfo'
import { EMPTY_FILTER, setsOf, useLibrary } from './library'
import { useAccount } from './hooks'
import { isCapacitorApp } from './platform'
import { PapersHome } from './PapersTab'
import SavedTab from './SavedTab'
import AccountTab from './AccountTab'
import DownloadSheet from './DownloadSheet'
import SignIn, { StudentsOnly } from './SignIn'
import Inbox, { AnnouncementPopup } from './Inbox'
import { useAnnouncements } from './announcements'
import { startPush, updatePushProfile } from './push'

// The PDF viewer (with PDF.js) loads on first use, so the app opens fast.
const Viewer = lazy(() => import('./Viewer'))
const viewerFallback = <div className="mv-viewer"><div className="mv-state"><span className="mv-spinner" /></div></div>

const TABS = [
  ['papers', 'Papers', BookOpen],
  ['saved', 'Saved', Download],
  ['account', 'Account', UserRound],
]
const PATHWAY_KEY = 'mobile-pathway'
const FILTER_KEY = 'mobile-filter'
const savedFilter = () => { try { return { ...EMPTY_FILTER, ...JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') } } catch { return EMPTY_FILTER } }

// Staff accounts are told this app's account features are for students; everyone else gets the login form.
const LoginScreen = ({ staffEmail, reason, onClose }) => staffEmail ? <StudentsOnly email={staffEmail} onClose={onClose} /> : <SignIn reason={reason} onClose={onClose} />

export default function MobileApp() {
  const { session, member } = useAccount()
  const library = useLibrary()
  const [tab, setTab] = useState('papers')
  const [pathway, setPathwayState] = useState(() => PATHWAYS.find((item) => item.id === localStorage.getItem(PATHWAY_KEY))?.id || 'IGCSE')
  // Subject and Code dropdowns on the Papers screen; remembered so the app reopens where the student left off.
  const [filter, setFilterState] = useState(savedFilter)
  const setFilter = useCallback((value) => { setFilterState(value); localStorage.setItem(FILTER_KEY, JSON.stringify(value)) }, [])
  const filtered = Boolean(filter.subject || filter.code)
  const [viewing, setViewing] = useState(null)
  const [sheet, setSheet] = useState(null)
  // Announcements inbox: null when closed, otherwise { highlight } (the announcement a notification was tapped for).
  const [inbox, setInbox] = useState(null)
  const announcements = useAnnouncements(member)
  const main = useRef(null)
  const setPathway = (value) => { setPathwayState(value); localStorage.setItem(PATHWAY_KEY, value); setFilter(EMPTY_FILTER) }

  // Anyone can browse, search and read question papers without an account. Solutions and downloads need a student
  // login: the action waits behind the login screen and carries on by itself once the student has signed in.
  const signedIn = session.status === 'ready' && session.role === 'student'
  const signedInRef = useRef(signedIn)
  const [login, setLogin] = useState(null)
  const pending = useRef(null)
  const requireLogin = useCallback((reason, action) => {
    if (signedInRef.current) return action()
    pending.current = action
    setLogin({ reason })
  }, [])
  useEffect(() => {
    signedInRef.current = signedIn
    if (!signedIn || !pending.current) return
    const action = pending.current
    pending.current = null
    setLogin(null)
    action()
  }, [signedIn])
  const closeLogin = useCallback(() => { pending.current = null; setLogin(null) }, [])

  const open = useCallback((set, paper) => {
    if (paper.kind === 'solved-question-paper') requireLogin('solution', () => setViewing({ set, paper }))
    else setViewing({ set, paper })
  }, [requireLogin])
  const openDownloads = useCallback((set) => requireLogin('download', () => setSheet(set)), [requireLogin])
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
    if (login) { closeLogin(); return true }
    if (inbox) { setInbox(null); return true }
    if (viewing) { setViewing(null); return true }
    if (sheet) { setSheet(null); return true }
    if (tab === 'papers' && filtered) { setFilter(EMPTY_FILTER); return true }
    if (tab !== 'papers') { setTab('papers'); return true }
    return false
  } })
  useEffect(() => {
    if (!isCapacitorApp) return undefined
    const handle = NativeApp.addListener('backButton', () => { if (!back.current()) NativeApp.minimizeApp() })
    return () => { handle.then((listener) => listener.remove()) }
  }, [])
  useEffect(() => { main.current?.scrollTo(0, 0) }, [tab, filter])
  // Phone notifications: ask once, keep this device's free / Gold audience current, open the inbox when one is tapped.
  useEffect(() => { startPush((id) => { setViewing(null); setInbox({ highlight: id }) }) }, [])
  useEffect(() => { if (session.status !== 'loading') updatePushProfile({ member, uid: signedIn ? session.user.uid : null }) }, [session.status, member, signedIn, session.user])
  // Warm up the viewer in the background so the first paper opens without waiting for it.
  useEffect(() => { const timer = setTimeout(() => import('./Viewer'), 1200); return () => clearTimeout(timer) }, [])

  const staff = session.status === 'ready' && session.user && session.role !== 'student'
  const firstName = signedIn ? (session.profile?.displayName || session.user.displayName || 'there').split(' ')[0] : ''
  return <div className="m-app">
    <nav className="m-tabs" aria-label="Sections">
      <img className="m-tabs-logo" src="./logo.png" alt="" width="40" height="40" />
      {TABS.map(([id, label, Icon]) => <button key={id} type="button" className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => { if (id === tab && id === 'papers') setFilter(EMPTY_FILTER); setTab(id) }}>
        <Icon size={23} /><span>{label}</span>
      </button>)}
    </nav>
    <main className="m-main" ref={main}>
      {tab === 'papers' && <PapersHome pathway={pathway} setPathway={setPathway} filter={filter} setFilter={setFilter} member={member} onOpen={open} onDownload={openDownloads} onOpenRecent={openStored} firstName={firstName} unread={announcements.unread} onOpenInbox={() => setInbox({ highlight: '' })} />}
      {tab === 'saved' && (signedIn ? <SavedTab member={member} onOpen={openStored} />
        : <div className="mp-screen"><header className="mp-top"><h1>Saved</h1></header><div className="mv-empty">
          <span className="mv-empty-icon"><Download size={28} /></span>
          <h3>Log in to download papers</h3>
          <p>Save question papers, mark schemes and solutions on this device and revise without internet.</p>
          <button type="button" className="mv-button mv-button-primary" onClick={() => requireLogin('download', () => {})}><LogIn size={18} /> Log in</button>
        </div></div>)}
      {tab === 'account' && (signedIn ? <AccountTab session={session} /> : session.status === 'loading' ? <div className="mv-empty"><span className="mv-spinner" /></div> : <LoginScreen staffEmail={staff ? session.user.email : ''} reason="account" />)}
    </main>
    {sheet && <DownloadSheet set={sheet} member={member} onClose={() => setSheet(null)} />}
    {viewing && <Suspense fallback={viewerFallback}><Viewer key={viewing.paper.id} set={viewing.set} initial={viewing.paper} member={member} requireLogin={requireLogin} onClose={() => setViewing(null)} /></Suspense>}
    {inbox && announcements.items && <Inbox items={announcements.items} read={announcements.read} highlightId={inbox.highlight} onClose={() => setInbox(null)} />}
    {announcements.popup && !viewing && !inbox && !login && !sheet && <AnnouncementPopup key={announcements.popup.id} item={announcements.popup} onShowAll={() => setInbox({ highlight: '' })} />}
    {login && <div className="ms-login-overlay"><LoginScreen staffEmail={staff ? session.user.email : ''} reason={login.reason} onClose={closeLogin} /></div>}
  </div>
}
