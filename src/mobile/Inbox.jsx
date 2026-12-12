import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BellRing, ExternalLink, Megaphone, Sparkles } from 'lucide-react'
import { kindLabel } from '../firebase/announcementRules'
import { markAllRead, markPopupSeen } from './announcements'

const KIND_ICONS = { announcement: BellRing, update: Sparkles, offer: Megaphone }
const ago = (time) => {
  if (!time) return ''
  const minutes = Math.round((Date.now() - time) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  return new Date(time).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

const Kind = ({ kind }) => {
  const Icon = KIND_ICONS[kind] || BellRing
  return <span className={`mi-kind mi-kind-${kind || 'announcement'}`}><Icon size={13} /> {kindLabel(kind)}</span>
}
const LinkButton = ({ item, onClick, primary }) => item.linkUrl
  ? <a className={primary ? 'mv-button mv-button-primary mv-button-block' : 'mv-button mi-link'} href={item.linkUrl} target="_blank" rel="noreferrer" onClick={onClick}>{item.linkLabel || 'Learn more'} <ExternalLink size={16} /></a>
  : null

// Announcements, updates and offers, newest first. Everything is marked as read when the inbox opens; the ones that
// were new stay highlighted until it closes.
export default function Inbox({ items, read, highlightId, onClose }) {
  const [wasUnread] = useState(() => new Set(items.filter((item) => !read.has(item.id)).map((item) => item.id)))
  const list = useRef(null)
  const ids = items.map((item) => item.id).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run only when the list of announcements changes
  useEffect(() => { markAllRead(items) }, [ids])
  useEffect(() => { if (highlightId) list.current?.querySelector(`[data-id="${CSS.escape(highlightId)}"]`)?.scrollIntoView({ block: 'center' }) }, [highlightId])

  return <div className="mi-inbox" role="dialog" aria-modal="true" aria-labelledby="mi-title">
    <header className="mp-bar mi-bar">
      <button type="button" className="mv-icon" onClick={onClose} aria-label="Back"><ArrowLeft size={22} /></button>
      <div><h1 id="mi-title">Updates</h1><p>News, announcements and offers from Philomathean</p></div>
    </header>
    <div className="mi-list" ref={list}>
      {!items.length ? <div className="mv-empty">
        <span className="mv-empty-icon"><BellRing size={28} /></span>
        <h3>No updates yet</h3>
        <p>New papers, important dates and offers from the institute will appear here.</p>
      </div> : items.map((item) => <article key={item.id} data-id={item.id} className={`mi-card${wasUnread.has(item.id) ? ' mi-new' : ''}${item.id === highlightId ? ' mi-highlight' : ''}`}>
        <div className="mi-card-head"><Kind kind={item.kind} /><time>{ago(item.createdAt)}</time>{wasUnread.has(item.id) && <span className="mi-dot" aria-label="New" />}</div>
        {item.imageUrl && <img className="mi-image" src={item.imageUrl} alt="" loading="lazy" />}
        <h2>{item.title}</h2>
        <p>{item.body}</p>
        <LinkButton item={item} />
      </article>)}
    </div>
  </div>
}

// Important news, shown once when the app opens (admin panel → "Pop up when the app opens").
export function AnnouncementPopup({ item, onShowAll }) {
  const close = () => markPopupSeen(item.id)
  return <div className="mv-sheet-backdrop mi-popup-backdrop" role="presentation" onClick={close}>
    <section className="mi-popup" role="alertdialog" aria-modal="true" aria-labelledby="mi-popup-title" onClick={(event) => event.stopPropagation()}>
      {item.imageUrl && <img className="mi-popup-image" src={item.imageUrl} alt="" />}
      <div className="mi-popup-body">
        <Kind kind={item.kind} />
        <h2 id="mi-popup-title">{item.title}</h2>
        <p>{item.body}</p>
        <div className="mi-popup-actions">
          {item.linkUrl ? <LinkButton item={item} primary onClick={close} /> : <button type="button" className="mv-button mv-button-primary mv-button-block" onClick={close}>Got it</button>}
          <button type="button" className="ms-link" onClick={() => { close(); onShowAll() }}>{item.linkUrl ? 'Not now · see all updates' : 'See all updates'}</button>
        </div>
      </div>
    </section>
  </div>
}
