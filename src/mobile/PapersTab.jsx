import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, ChevronDown, ChevronRight, Clock, Download, FileCheck2, FileText, Lightbulb, Lock, Search, X } from 'lucide-react'
import { filterPapers, groupPapers, levelLabel, LEVELS, pairPapers, PATHWAYS, SESSION_LABELS } from '../components/site/paperInfo'
import { DOCS, EMPTY_FILTER, setsOf, subjectsOf, useLibrary } from './library'
import { canOpen } from './files'
import { useRecent } from './hooks'

const ICONS = { questionPaper: FileText, markScheme: FileCheck2, solvedQuestionPaper: Lightbulb }
const sessionText = (set) => set.paperType === 'topic-wise' ? set.topic : [SESSION_LABELS[set.session] || set.session, set.year].filter(Boolean).join(' ')

// One exam paper: its question paper, mark scheme and solution are each one tap away.
export const PaperCard = memo(function PaperCard({ set, member, onOpen, onDownload, showSession }) {
  return <article className="mp-card">
    <div className="mp-card-head">
      <div>
        <h3>{set.name}{set.level && <span className={`mp-level mp-level-${set.level}`}>{levelLabel(set.level)}</span>}</h3>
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

// The Code dropdown's value for a subject listed without a syllabus code.
const NO_CODE = '-'
const codeValue = (subject) => subject.code || NO_CODE

function Dropdown({ label, value, onChange, children }) {
  return <label className={value ? 'mp-select active' : 'mp-select'}>
    <span>{label}</span>
    <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
    <ChevronDown size={18} aria-hidden="true" />
  </label>
}

// Papers screen. Two dropdowns, Subject and Code, filter it: subjects that match are listed, and once the
// choice comes down to one subject its papers appear right here.
export function PapersHome({ pathway, setPathway, filter, setFilter, member, onOpen, onDownload, onOpenRecent, firstName, unread = 0, onOpenInbox }) {
  const library = useLibrary()
  const recent = useRecent()
  const [query, setQuery] = useState('')
  const subjects = useMemo(() => subjectsOf(library.papers, pathway), [library.papers, pathway])
  const counts = useMemo(() => Object.fromEntries(PATHWAYS.map((item) => [item.id, library.papers.filter((paper) => paper.pathway === item.id && paper.kind === 'question-paper').length])), [library.papers])

  const names = useMemo(() => [...new Set(subjects.map((subject) => subject.label))].sort((first, second) => first.localeCompare(second)), [subjects])
  const codes = useMemo(() => [...new Set(subjects.filter((subject) => !filter.subject || subject.label === filter.subject).map(codeValue))]
    .sort((first, second) => (first === NO_CODE) - (second === NO_CODE) || first.localeCompare(second)), [subjects, filter.subject])
  const matches = useMemo(() => subjects.filter((subject) => (!filter.subject || subject.label === filter.subject) && (!filter.code || codeValue(subject) === filter.code)), [subjects, filter])
  const filtered = Boolean(filter.subject || filter.code)
  const chosen = filtered && matches.length === 1 ? matches[0] : null
  const matchKeys = useMemo(() => new Set(matches.map((subject) => subject.key)), [matches])
  const scopedPapers = useMemo(() => library.papers.filter((paper) => paper.pathway === pathway && DOCS.some((doc) => doc.kind === paper.kind) && (!filtered || matchKeys.has(paper.subjectKey))), [library.papers, pathway, filtered, matchKeys])
  const searching = query.trim().length >= 2

  const pickSubject = (name) => {
    const options = subjects.filter((subject) => subject.label === name).map(codeValue)
    setFilter({ subject: name, code: options.length === 1 ? options[0] : options.includes(filter.code) ? filter.code : '' })
  }
  // A code belongs to one subject, so choosing it fills in the subject too.
  const pickCode = (code) => setFilter({ subject: filter.subject || subjects.find((subject) => codeValue(subject) === code)?.label || '', code })
  const openSubject = (key) => { const subject = subjects.find((item) => item.key === key); if (subject) setFilter({ subject: subject.label, code: codeValue(subject) }); setQuery('') }

  return <div className="mp-screen">
    <header className="mp-top">
      {firstName && <p className="mp-hello">Hi {firstName} 👋</p>}
      <div className="mp-title-row">
        <h1>Past papers</h1>
        <button type="button" className="mv-icon mp-bell" onClick={onOpenInbox} aria-label={unread ? `Updates, ${unread} new` : 'Updates'}>
          <Bell size={23} />{unread > 0 && <span className="mp-badge">{unread > 9 ? '9+' : unread}</span>}
        </button>
      </div>
      <div className="mp-pathways" role="tablist" aria-label="Exam board">
        {PATHWAYS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={item.id === pathway} className={item.id === pathway ? 'active' : ''} onClick={() => setPathway(item.id)}>
          {item.title}{counts[item.id] ? <small>{counts[item.id].toLocaleString('en-IN')}</small> : null}
        </button>)}
      </div>
      {subjects.length > 0 && <div className="mp-dropdowns">
        <Dropdown label="Subject" value={filter.subject} onChange={(value) => (value ? pickSubject(value) : setFilter(EMPTY_FILTER))}>
          <option value="">All subjects</option>
          {names.map((name) => <option key={name} value={name}>{name}</option>)}
        </Dropdown>
        <Dropdown label="Code" value={filter.code} onChange={(value) => (value ? pickCode(value) : setFilter({ ...filter, code: '' }))}>
          <option value="">All codes</option>
          {codes.map((code) => <option key={code} value={code}>{code === NO_CODE ? 'No code' : code}</option>)}
        </Dropdown>
        {filtered && <button type="button" className="mp-clear" onClick={() => setFilter(EMPTY_FILTER)} aria-label="Clear subject and code"><X size={18} /></button>}
      </div>}
      <label className="mp-search">
        <Search size={19} aria-hidden="true" />
        <input type="search" enterKeyHint="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={chosen ? "Search e.g. paper 22 or 2023" : 'Subject, code (0625/22) or year'} aria-label="Search papers" />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={18} /></button>}
      </label>
    </header>

    {library.status === 'loading' ? <div className="mp-subjects" aria-busy="true">{Array.from({ length: 6 }, (_, index) => <div key={index} className="mp-subject mv-skeleton" />)}</div>
      : library.status === 'error' ? <div className="mv-empty"><h3>You’re offline</h3><p>Connect to the internet once to load the paper list. Papers you save open offline after that.</p></div>
        : searching ? <SearchResults papers={scopedPapers} query={query.trim()} member={member} onOpen={onOpen} onDownload={onDownload} onSubject={openSubject} subjects={matches} />
          : chosen ? <SubjectPaperList key={chosen.key} subject={chosen} member={member} onOpen={onOpen} onDownload={onDownload} />
            : <>
              {!filtered && recent?.some((item) => item.pathway === pathway) && <section className="mp-section">
                <h2 className="mp-heading"><Clock size={15} /> Continue where you left off</h2>
                <div className="mp-recent">{recent.filter((item) => item.pathway === pathway).slice(0, 6).map((item) => <button key={item.paperId} type="button" onClick={() => onOpenRecent(item)}>
                  <strong>{item.name}</strong><span>{[item.subjectLabel, item.code].filter(Boolean).join(' · ')}</span><em>{DOCS.find((doc) => doc.kind === item.kind)?.label}</em>
                </button>)}</div>
              </section>}
              <section className="mp-section">
                <h2 className="mp-heading">{filtered ? `Choose a code` : 'Choose a subject'}{filtered && <span>{matches.length}</span>}</h2>
                {matches.length ? <div className="mp-subjects">{matches.map((subject) => <SubjectRow key={subject.key} subject={subject} onOpen={openSubject} />)}</div>
                  : subjects.length ? <div className="mv-empty"><h3>No match</h3><p>No subject has that code. Pick another code or clear the filter.</p></div>
                    : <div className="mv-empty"><h3>Coming soon</h3><p>{PATHWAYS.find((item) => item.id === pathway)?.title} papers are being added. Check back shortly.</p></div>}
              </section>
            </>}
  </div>
}

const GROUP_STEP = 4
const LEVEL_KEY = 'paper-level' // the student's Core / Extended choice, kept for next time
const savedLevel = () => { try { return localStorage.getItem(LEVEL_KEY) || '' } catch { return '' } }
// One subject's papers, grouped by exam session (newest first), with Core / Extended (maths), year and
// "with solutions" filters.
function SubjectPaperList({ subject, member, onOpen, onDownload }) {
  const library = useLibrary()
  const sets = useMemo(() => setsOf(library.papers, subject.key), [library.papers, subject.key])
  const [year, setYear] = useState('')
  const [chosenLevel, setChosenLevel] = useState(savedLevel)
  const [solutionsOnly, setSolutionsOnly] = useState(false)
  const [limit, setLimit] = useState(GROUP_STEP)
  const sentinel = useRef(null)
  const levels = useMemo(() => LEVELS.filter((item) => sets.some((set) => set.level === item.id)), [sets])
  const level = levels.length > 1 && levels.some((item) => item.id === chosenLevel) ? chosenLevel : ''
  const levelSets = useMemo(() => (level ? sets.filter((set) => set.level === level) : sets), [sets, level])
  const years = useMemo(() => [...new Set(levelSets.map((set) => set.year).filter(Boolean))].sort((first, second) => second - first), [levelSets])
  const groups = useMemo(() => groupPapers(levelSets.filter((set) => (!year || String(set.year) === year) && (!solutionsOnly || set.solvedQuestionPaper))), [levelSets, year, solutionsOnly])

  // Older sessions load as the student scrolls, so long subjects stay quick.
  useEffect(() => {
    const element = sentinel.current
    if (!element) return undefined
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setLimit((value) => value + GROUP_STEP) }, { rootMargin: '600px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [groups.length, limit])
  const pick = (value) => { setYear(value); setLimit(GROUP_STEP) }
  const pickLevel = (value) => {
    setChosenLevel(value); setLimit(GROUP_STEP)
    try { localStorage.setItem(LEVEL_KEY, value) } catch { /* private mode: not remembered */ }
  }

  return <>
    <p className="mp-summary"><b>{subject.label}{subject.code ? ` ${subject.code}` : ''}</b> · {sets.length} {sets.length === 1 ? 'paper' : 'papers'}{subject.solutions ? ` · ${subject.solutions} with solutions` : ''}</p>
    <div className="mp-filters">
      {levels.length > 1 && <div className="mp-chips mp-levels" role="group" aria-label="Core or Extended">
        <button type="button" className={!level ? 'active' : ''} aria-pressed={!level} onClick={() => pickLevel('')}>All levels</button>
        {levels.map((item) => <button key={item.id} type="button" className={level === item.id ? 'active' : ''} aria-pressed={level === item.id} onClick={() => pickLevel(item.id)}>{item.label} <small>{sets.filter((set) => set.level === item.id).length}</small></button>)}
      </div>}
      {years.length > 1 && <div className="mp-chips" role="group" aria-label="Year">
        <button type="button" className={!year ? 'active' : ''} aria-pressed={!year} onClick={() => pick('')}>All years</button>
        {years.map((item) => <button key={item} type="button" className={year === String(item) ? 'active' : ''} aria-pressed={year === String(item)} onClick={() => pick(String(item))}>{item}</button>)}
      </div>}
      {sets.some((set) => set.solvedQuestionPaper) && <button type="button" className={solutionsOnly ? 'mp-toggle active' : 'mp-toggle'} aria-pressed={solutionsOnly} onClick={() => { setSolutionsOnly(!solutionsOnly); setLimit(GROUP_STEP) }}><Lightbulb size={15} /> With solutions</button>}
    </div>
    {groups.length ? groups.slice(0, limit).map((group) => <section className="mp-section" key={group.key}>
      <h2 className="mp-heading mp-sticky">{group.title}<span>{group.papers.length}</span></h2>
      <div className="mp-grid">{group.papers.map((set) => <PaperCard key={set.id} set={set} member={member} onOpen={onOpen} onDownload={onDownload} />)}</div>
    </section>) : <div className="mv-empty"><h3>No papers here</h3><p>Try another year{level ? ` or show ${level === 'core' ? 'Extended' : 'Core'} papers too` : ''}{solutionsOnly ? ' or switch off “With solutions”' : ''}.</p></div>}
    {limit < groups.length && <div ref={sentinel} className="mp-more"><span className="mv-spinner mv-spinner-small" /></div>}
  </>
}
