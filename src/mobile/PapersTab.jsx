import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, Clock, Download, FileCheck2, FileText, Lightbulb, Lock, Search, X } from 'lucide-react'
import { filterPapers, groupPapers, pairPapers, PATHWAYS, SESSION_LABELS } from '../components/site/paperInfo'
import { DOCS, setsOf, subjectsOf, useLibrary } from './library'
import { canOpen } from './files'
import { useRecent } from './hooks'

const ICONS = { questionPaper: FileText, markScheme: FileCheck2, solvedQuestionPaper: Lightbulb }
const sessionText = (set) => set.paperType === 'topic-wise' ? set.topic : [SESSION_LABELS[set.session] || set.session, set.year].filter(Boolean).join(' ')

// One exam paper: its question paper, mark scheme and solution are each one tap away.
export const PaperCard = memo(function PaperCard({ set, member, onOpen, onDownload, showSession }) {
  return <article className="mp-card">
    <div className="mp-card-head">
      <div>
        <h3>{set.name}</h3>
        <p>{[showSession && set.subjectLabel, set.code, showSession && sessionText(set)].filter(Boolean).join(' · ')}</p>
      </div>
      <button type="button" className="mv-icon mv-icon-soft" onClick={() => onDownload(set)} aria-label={`Download ${set.name}`}><Download size={19} /></button>
    </div>
    <div className="mp-card-docs">
      {DOCS.map(({ slot, short, label }) => {
        const paper = set[slot]
        if (!paper) return null
        const Icon = canOpen(paper, member) ? ICONS[slot] : Lock
        return <button key={slot} type="button" className={`mp-doc mp-doc-${slot}${canOpen(paper, member) ? '' : ' mp-doc-locked'}`} onClick={() => onOpen(set, paper)} aria-label={`${label}${canOpen(paper, member) ? '' : ' (Gold members)'}: ${set.name}`}>
          <Icon size={16} /> {short}
        </button>
      })}
    </div>
  </article>
})

function SearchResults({ papers, query, member, onOpen, onDownload, onSubject, subjects }) {
  const matchingSubjects = subjects.filter((subject) => `${subject.label} ${subject.code}`.toLowerCase().includes(query.toLowerCase())).slice(0, 6)
  const sets = useMemo(() => {
    const hits = filterPapers(papers, { query })
    return groupPapers(pairPapers(hits.slice(0, 400))).flatMap((group) => group.papers).slice(0, 40)
  }, [papers, query])
  if (!matchingSubjects.length && !sets.length) return <div className="mv-empty"><h3>Nothing found</h3><p>Try a subject name or a paper code like 0625/22 or a year like 2023.</p></div>
  return <>
    {matchingSubjects.length > 0 && <section className="mp-section"><h2 className="mp-heading">Subjects</h2><div className="mp-subjects">{matchingSubjects.map((subject) => <SubjectRow key={subject.key} subject={subject} onOpen={onSubject} />)}</div></section>}
    {sets.length > 0 && <section className="mp-section"><h2 className="mp-heading">Papers</h2><div className="mp-grid">{sets.map((set) => <PaperCard key={set.id} set={set} member={member} onOpen={onOpen} onDownload={onDownload} showSession />)}</div></section>}
  </>
}

const SubjectRow = ({ subject, onOpen }) => <button type="button" className="mp-subject" onClick={() => onOpen(subject.key)}>
  <span className="mp-subject-badge" aria-hidden="true">{subject.label.slice(0, 2)}</span>
  <span className="mp-subject-text">
    <strong>{subject.label}{subject.code && <small> {subject.code}</small>}</strong>
    <span>{subject.papers} {subject.papers === 1 ? 'paper' : 'papers'}{subject.solutions ? ` · ${subject.solutions} ${subject.solutions === 1 ? 'solution' : 'solutions'}` : ''}{subject.range ? ` · ${subject.range}` : ''}</span>
  </span>
  <ChevronRight size={20} aria-hidden="true" />
</button>

export function PapersHome({ pathway, setPathway, member, onSubject, onOpen, onDownload, onOpenRecent, firstName }) {
  const library = useLibrary()
  const recent = useRecent()
  const [query, setQuery] = useState('')
  const subjects = useMemo(() => subjectsOf(library.papers, pathway), [library.papers, pathway])
  const pathwayPapers = useMemo(() => library.papers.filter((paper) => paper.pathway === pathway && DOCS.some((doc) => doc.kind === paper.kind)), [library.papers, pathway])
  const counts = useMemo(() => Object.fromEntries(PATHWAYS.map((item) => [item.id, library.papers.filter((paper) => paper.pathway === item.id && paper.kind === 'question-paper').length])), [library.papers])
  const searching = query.trim().length >= 2

  return <div className="mp-screen">
    <header className="mp-top">
      {firstName && <p className="mp-hello">Hi {firstName} 👋</p>}
      <h1>Past papers</h1>
      <label className="mp-search">
        <Search size={19} aria-hidden="true" />
        <input type="search" enterKeyHint="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Subject, code (0625/22) or year" aria-label="Search papers" />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={18} /></button>}
      </label>
      <div className="mp-pathways" role="tablist" aria-label="Exam board">
        {PATHWAYS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={item.id === pathway} className={item.id === pathway ? 'active' : ''} onClick={() => setPathway(item.id)}>
          {item.title}{counts[item.id] ? <small>{counts[item.id].toLocaleString('en-IN')}</small> : null}
        </button>)}
      </div>
    </header>

    {library.status === 'loading' ? <div className="mp-subjects" aria-busy="true">{Array.from({ length: 6 }, (_, index) => <div key={index} className="mp-subject mv-skeleton" />)}</div>
      : library.status === 'error' ? <div className="mv-empty"><h3>You’re offline</h3><p>Connect to the internet once to load the paper list. Papers you save open offline after that.</p></div>
        : searching ? <SearchResults papers={pathwayPapers} query={query.trim()} member={member} onOpen={onOpen} onDownload={onDownload} onSubject={onSubject} subjects={subjects} />
          : <>
            {recent?.some((item) => item.pathway === pathway) && <section className="mp-section">
              <h2 className="mp-heading"><Clock size={15} /> Continue where you left off</h2>
              <div className="mp-recent">{recent.filter((item) => item.pathway === pathway).slice(0, 6).map((item) => <button key={item.paperId} type="button" onClick={() => onOpenRecent(item)}>
                <strong>{item.name}</strong><span>{[item.subjectLabel, item.code].filter(Boolean).join(' · ')}</span><em>{DOCS.find((doc) => doc.kind === item.kind)?.label}</em>
              </button>)}</div>
            </section>}
            <section className="mp-section">
              <h2 className="mp-heading">Choose a subject</h2>
              {subjects.length ? <div className="mp-subjects">{subjects.map((subject) => <SubjectRow key={subject.key} subject={subject} onOpen={onSubject} />)}</div>
                : <div className="mv-empty"><h3>Coming soon</h3><p>{PATHWAYS.find((item) => item.id === pathway)?.title} papers are being added. Check back shortly.</p></div>}
            </section>
          </>}
  </div>
}

const GROUP_STEP = 4
export function SubjectPapers({ subjectKey, member, onBack, onOpen, onDownload }) {
  const library = useLibrary()
  const sets = useMemo(() => setsOf(library.papers, subjectKey), [library.papers, subjectKey])
  const [year, setYear] = useState('')
  const [solutionsOnly, setSolutionsOnly] = useState(false)
  const [limit, setLimit] = useState(GROUP_STEP)
  const sentinel = useRef(null)
  const years = useMemo(() => [...new Set(sets.map((set) => set.year).filter(Boolean))].sort((first, second) => second - first), [sets])
  const groups = useMemo(() => groupPapers(sets.filter((set) => (!year || String(set.year) === year) && (!solutionsOnly || set.solvedQuestionPaper))), [sets, year, solutionsOnly])
  const first = sets[0]

  // Older sessions load as the student scrolls, so long subjects stay quick.
  useEffect(() => {
    const element = sentinel.current
    if (!element) return undefined
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setLimit((value) => value + GROUP_STEP) }, { rootMargin: '600px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [groups.length, limit])
  const pick = (value) => { setYear(value); setLimit(GROUP_STEP) }

  return <div className="mp-screen">
    <header className="mp-bar">
      <button type="button" className="mv-icon" onClick={onBack} aria-label="Back to subjects"><ArrowLeft size={22} /></button>
      <div><h1>{first?.subjectLabel || 'Papers'}</h1><p>{[first?.subjectCode, `${sets.length} ${sets.length === 1 ? 'paper' : 'papers'}`].filter(Boolean).join(' · ')}</p></div>
    </header>
    <div className="mp-filters">
      <div className="mp-chips" role="group" aria-label="Year">
        <button type="button" className={!year ? 'active' : ''} aria-pressed={!year} onClick={() => pick('')}>All years</button>
        {years.map((item) => <button key={item} type="button" className={year === String(item) ? 'active' : ''} aria-pressed={year === String(item)} onClick={() => pick(String(item))}>{item}</button>)}
      </div>
      {sets.some((set) => set.solvedQuestionPaper) && <button type="button" className={solutionsOnly ? 'mp-toggle active' : 'mp-toggle'} aria-pressed={solutionsOnly} onClick={() => { setSolutionsOnly(!solutionsOnly); setLimit(GROUP_STEP) }}><Lightbulb size={15} /> With solutions</button>}
    </div>
    {groups.length ? groups.slice(0, limit).map((group) => <section className="mp-section" key={group.key}>
      <h2 className="mp-heading mp-sticky">{group.title}<span>{group.papers.length}</span></h2>
      <div className="mp-grid">{group.papers.map((set) => <PaperCard key={set.id} set={set} member={member} onOpen={onOpen} onDownload={onDownload} />)}</div>
    </section>) : <div className="mv-empty"><h3>No papers here</h3><p>Try another year{solutionsOnly ? ' or switch off “With solutions”' : ''}.</p></div>}
    {limit < groups.length && <div ref={sentinel} className="mp-more"><span className="mv-spinner mv-spinner-small" /></div>}
  </div>
}
