import { useEffect, useMemo, useState } from 'react'
import { BarChart3, CalendarDays, Eye, FileCheck2, FileText, NotebookPen, RefreshCw, Search, Smartphone, Users } from 'lucide-react'
import { loadPaperViews, loadPaperViewStats, loadVisitorStats } from '../../firebase/analytics'
import { describePaper, pairPapers, SESSION_LABELS } from '../site/paperInfo'
import { EmptyState, SkeletonRows } from './AdminUI'

const number = (value) => typeof value === 'number' ? value.toLocaleString('en-IN') : '—'
const PAGE = 50

function Stat({ label, value, icon: Icon, tone, hint }) {
  return <div className={`adm-stat adm-stat-${tone}`}>
    <span className="adm-stat-icon"><Icon size={19} /></span>
    <span className="adm-stat-label">{label}{hint && <small className="adm-stat-hint">{hint}</small>}</span>
    <strong>{value === undefined ? <span className="adm-stat-skeleton" /> : number(value)}</strong>
  </div>
}

// Turns one counter per paper file into one row per exam paper: question paper, mark scheme and solved paper side by side.
const toRows = (views) => pairPapers(views.map((item) => describePaper({ ...item, resourceType: item.kind })))
  .map((set) => {
    const qp = set.questionPaper?.views || 0
    const ms = set.markScheme?.views || 0
    const solved = set.solvedQuestionPaper?.views || 0
    const other = set.papers.reduce((sum, paper) => sum + (paper.views || 0), 0) - qp - ms - solved
    return { key: set.key, name: set.name, code: set.code, subject: set.subjectLabel, subjectKey: set.subjectKey,
      when: [SESSION_LABELS[set.session] || set.session, set.year].filter(Boolean).join(' '), qp, ms, solved, other, total: qp + ms + solved + other }
  })

export default function AnalyticsManager({ notify }) {
  const [visitors, setVisitors] = useState({})
  const [paperStats, setPaperStats] = useState({})
  const [views, setViews] = useState(null)
  const [token, setToken] = useState(0)
  const [subject, setSubject] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('total')
  const [shown, setShown] = useState(PAGE)

  useEffect(() => {
    let active = true
    const fail = (what) => () => { if (active) notify?.('error', `${what} could not be loaded. Check that the latest Firestore rules are published.`) }
    loadVisitorStats().then((next) => { if (active) setVisitors(next) }).catch(fail('Visitor numbers'))
    loadPaperViewStats().then((next) => { if (active) setPaperStats(next) }).catch(fail('Paper view totals'))
    loadPaperViews().then((next) => { if (active) setViews(next) }).catch(() => { if (active) setViews([]) })
    return () => { active = false }
  }, [token, notify])

  const rows = useMemo(() => views ? toRows(views) : [], [views])
  const subjects = useMemo(() => [...new Map(rows.map((row) => [row.subjectKey, `${row.subject}${row.code ? ` ${row.code.split('/')[0]}` : ''}`])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [rows])
  const visible = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    return rows.filter((row) => (!subject || row.subjectKey === subject)
      && words.every((word) => `${row.name} ${row.code} ${row.subject} ${row.when}`.toLowerCase().includes(word.replace('/', '-')) || `${row.code}`.includes(word)))
      .sort((a, b) => b[sort] - a[sort] || b.total - a.total)
  }, [rows, subject, search, sort])
  const refresh = () => { setVisitors({}); setPaperStats({}); setViews(null); setShown(PAGE); setToken((value) => value + 1) }

  return <div className="adm-analytics">
    <section className="adm-panel">
      <div className="adm-panel-head">
        <div><h2>Website visitors</h2><p>Unique visitors are counted once per browser or app install; a visit is one browsing session (repeat visits within 20 minutes count once). Admin and teacher pages are not counted.</p></div>
        <button type="button" className="adm-button adm-button-ghost" onClick={refresh}><RefreshCw size={15} /> Refresh</button>
      </div>
      <div className="adm-stats adm-stats-inset">
        <Stat label="Unique visitors" hint="all time" value={visitors.unique} icon={Users} tone="blue" />
        <Stat label="Total visits" hint="all time" value={visitors.visits} icon={Eye} tone="orange" />
        <Stat label="Visitors today" value={visitors.today} icon={CalendarDays} tone="green" />
        <Stat label="Visitors this week" hint="last 7 days" value={visitors.week} icon={CalendarDays} tone="green" />
        <Stat label="Visitors this month" hint="last 30 days" value={visitors.month} icon={CalendarDays} tone="green" />
        <Stat label="App users" hint="phone & tablet app" value={visitors.app} icon={Smartphone} tone="amber" />
      </div>
    </section>

    <section className="adm-panel">
      <div className="adm-panel-head">
        <div><h2>Past paper views</h2><p>How many times each document was opened on the website or in the app (once per paper per browsing session). Locked solved papers that a visitor couldn't open are not counted.</p></div>
      </div>
      <div className="adm-stats adm-stats-inset">
        <Stat label="All paper views" value={paperStats.all} icon={BarChart3} tone="orange" />
        <Stat label="Question papers" value={paperStats.questionPaper} icon={FileText} tone="blue" />
        <Stat label="Mark schemes" value={paperStats.markScheme} icon={FileCheck2} tone="green" />
        <Stat label="Solved papers" value={paperStats.solved} icon={NotebookPen} tone="amber" />
      </div>

      <div className="adm-toolbar">
        <span className="adm-toolbar-label">Show</span>
        <select value={subject} onChange={(event) => { setSubject(event.target.value); setShown(PAGE) }} className={subject ? 'active' : ''} aria-label="Subject">
          <option value="">All subjects</option>
          {subjects.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort by">
          <option value="total">Most viewed overall</option>
          <option value="qp">Most viewed question papers</option>
          <option value="ms">Most viewed mark schemes</option>
          <option value="solved">Most viewed solved papers</option>
        </select>
        <label className="adm-analytics-search"><Search size={15} /><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setShown(PAGE) }} placeholder="Search e.g. 0607/22 or 2025" aria-label="Search papers" /></label>
      </div>

      {views === null ? <SkeletonRows count={6} />
        : !visible.length ? <EmptyState icon={BarChart3} title={rows.length ? 'No papers match' : 'No paper views yet'} message={rows.length ? 'Try another subject or search.' : 'Views appear here as soon as students open papers on the website or in the app.'} />
        : <div className="adm-list">
          <div className="adm-list-head adm-views-grid" aria-hidden="true"><span>Paper</span><span>Question paper</span><span>Mark scheme</span><span>Solved paper</span><span>Total</span></div>
          {visible.slice(0, shown).map((row) => <article className="adm-row adm-views-grid" key={row.key}>
            <div className="adm-row-main"><div><strong>{row.name}</strong><small>{[row.subject, row.code, row.when].filter(Boolean).join(' · ')}</small></div></div>
            <span className="adm-views-cell" data-label="Question paper">{number(row.qp)}</span>
            <span className="adm-views-cell" data-label="Mark scheme">{number(row.ms)}</span>
            <span className="adm-views-cell adm-views-solved" data-label="Solved paper">{number(row.solved)}</span>
            <span className="adm-views-cell adm-views-total" data-label="Total">{number(row.total)}</span>
          </article>)}
          {visible.length > shown && <div className="adm-analytics-more"><button type="button" className="adm-button adm-button-ghost" onClick={() => setShown((value) => value + PAGE)}>Show {Math.min(PAGE, visible.length - shown)} more of {number(visible.length - shown)}</button></div>}
        </div>}
    </section>
  </div>
}
