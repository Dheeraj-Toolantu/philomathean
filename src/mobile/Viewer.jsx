import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { ArrowLeft, Check, Download, Lock, Minus, Plus, RotateCw, Share2 } from 'lucide-react'
import { DOCS, docInfo } from './library'
import { canOpen, exportPaper, fileId, loadPdfData, savePaper } from './files'
import { trackPaperView } from '../firebase/analytics'
import { rememberOpened, useSavedList } from './hooks'
import { isNativeApp } from './platform'

GlobalWorkerOptions.workerSrc = workerUrl

const MIN_ZOOM = 1
const MAX_ZOOM = 4
const clamp = (value) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value))
// Canvases are drawn at the screen's pixel density (capped so big tablets at high zoom don't run out of memory).
const MAX_CANVAS_WIDTH = 4096

function Page({ pdf, number, width, ratio, onVisible }) {
  const box = useRef(null)
  const [near, setNear] = useState(number <= 2)
  useEffect(() => {
    const element = box.current
    const nearObserver = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '150% 0px' })
    const seenObserver = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) onVisible(number) }, { threshold: 0.5 })
    nearObserver.observe(element)
    seenObserver.observe(element)
    return () => { nearObserver.disconnect(); seenObserver.disconnect() }
  }, [number, onVisible])

  useEffect(() => {
    const element = box.current
    if (!near || !width) { element.querySelector('canvas')?.remove(); return undefined }
    let task = null
    let cancelled = false
    pdf.getPage(number).then((page) => {
      if (cancelled) return
      const base = page.getViewport({ scale: 1 })
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const scale = Math.min(width * dpr, MAX_CANVAS_WIDTH) / base.width
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      task = page.render({ canvas, canvasContext: canvas.getContext('2d', { alpha: false }), viewport })
      return task.promise.then(() => {
        if (cancelled) return
        // Swap in the sharper canvas only once it is drawn, so zooming never flashes a blank page.
        element.querySelector('canvas')?.remove()
        element.appendChild(canvas)
      })
    }).catch(() => {})
    return () => { cancelled = true; task?.cancel() }
  }, [pdf, number, width, near])

  return <div ref={box} className="mv-page" style={{ width, height: Math.round(width * ratio) }} data-page={number} aria-label={`Page ${number}`} />
}

export default function Viewer({ set, initial, member, requireLogin = (reason, action) => action(), onClose }) {
  const [paper, setPaperState] = useState(initial)
  const [attempt, setAttempt] = useState(0)
  // What has loaded, tagged with the document (and retry) it belongs to; anything else counts as still loading.
  const [loadState, setLoadState] = useState({ key: '', pdf: null, ratio: 1.414, state: 'loading', progress: 0 })
  const [zoom, setZoom] = useState(1)
  const [fitWidth, setFitWidth] = useState(0)
  const [current, setCurrent] = useState(1)
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState('')
  const savedList = useSavedList()
  const scroller = useRef(null)
  const inner = useRef(null)
  const pendingScroll = useRef(null)
  const zoomRef = useRef(1)
  useEffect(() => { zoomRef.current = zoom }, [zoom])
  const locked = !canOpen(paper, member)
  const isSaved = Boolean(savedList?.[fileId(paper)])
  const docs = DOCS.filter((doc) => set?.[doc.slot])
  const loadKey = `${paper.id}|${attempt}`
  const loaded_ = loadState.key === loadKey ? loadState : { pdf: null, ratio: 1.414, state: 'loading', progress: 0 }
  const { pdf, ratio } = loaded_
  const status = loaded_
  const setPaper = (item) => { zoomRef.current = 1; setZoom(1); setCurrent(1); setPaperState(item) }

  // Load the PDF (saved copy → recent cache → download).
  useEffect(() => {
    if (locked) return undefined
    let cancelled = false
    let task = null
    const key = `${paper.id}|${attempt}`
    loadPdfData(paper, member, (progress) => { if (!cancelled) setLoadState({ key, pdf: null, ratio: 1.414, state: 'loading', progress }) })
      .then((data) => { task = getDocument({ data, isEvalSupported: false }); return task.promise })
      .then(async (document) => {
        if (cancelled) return undefined
        const first = (await document.getPage(1)).getViewport({ scale: 1 })
        if (cancelled) return undefined
        setLoadState({ key, pdf: document, ratio: first.height / first.width, state: 'ready', progress: 1 })
        rememberOpened(paper, set)
        trackPaperView(paper, 'app')
      })
      .catch((error) => { if (!cancelled) setLoadState({ key, pdf: null, ratio: 1.414, state: error?.code === 'locked' ? 'locked' : 'error', progress: 0 }) })
    // Destroying the loading task frees the document and its worker (also if it is still loading).
    return () => { cancelled = true; task?.destroy() }
  }, [paper, member, locked, attempt, set])

  // Page width follows the screen (rotation, split view on tablets).
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return undefined
    const measure = () => setFitWidth(Math.min(element.clientWidth - 16, 1100))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Keep the point under the fingers in place after a zoom.
  useLayoutEffect(() => {
    const target = pendingScroll.current
    if (!target || !scroller.current) return
    scroller.current.scrollLeft = target.left
    scroller.current.scrollTop = target.top
    pendingScroll.current = null
  }, [zoom])

  const zoomTo = useCallback((next, focusX, focusY) => {
    const element = scroller.current
    if (!element) return
    const value = clamp(next)
    const rect = element.getBoundingClientRect()
    const x = focusX ?? rect.left + rect.width / 2
    const y = focusY ?? rect.top + rect.height / 2
    const factor = value / zoomRef.current
    pendingScroll.current = { left: (element.scrollLeft + x - rect.left) * factor - (x - rect.left), top: (element.scrollTop + y - rect.top) * factor - (y - rect.top) }
    zoomRef.current = value
    setZoom(value)
  }, [])

  // Pinch to zoom (scaled with CSS while the fingers move, re-drawn sharp when they lift) and double-tap to zoom.
  useEffect(() => {
    const element = scroller.current
    if (!element) return undefined
    let pinch = null
    let lastTap = 0
    const distance = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
    const start = (event) => {
      if (event.touches.length === 2) {
        const rect = element.getBoundingClientRect()
        const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2
        const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2
        pinch = { distance: distance(event.touches), scale: 1, midX, midY, originX: element.scrollLeft + midX - rect.left, originY: element.scrollTop + midY - rect.top }
        inner.current.style.transformOrigin = `${pinch.originX}px ${pinch.originY}px`
      } else if (event.touches.length === 1) {
        const now = Date.now()
        if (now - lastTap < 280) {
          event.preventDefault()
          const touch = event.touches[0]
          zoomTo(zoomRef.current > 1.2 ? 1 : 2.2, touch.clientX, touch.clientY)
          lastTap = 0
        } else lastTap = now
      }
    }
    const move = (event) => {
      if (!pinch || event.touches.length !== 2) return
      event.preventDefault()
      pinch.scale = distance(event.touches) / pinch.distance
      inner.current.style.transform = `scale(${pinch.scale})`
    }
    const end = () => {
      if (!pinch) return
      const { scale, midX, midY } = pinch
      pinch = null
      inner.current.style.transform = ''
      zoomTo(zoomRef.current * scale, midX, midY)
    }
    element.addEventListener('touchstart', start, { passive: false })
    element.addEventListener('touchmove', move, { passive: false })
    element.addEventListener('touchend', end)
    element.addEventListener('touchcancel', end)
    return () => {
      element.removeEventListener('touchstart', start)
      element.removeEventListener('touchmove', move)
      element.removeEventListener('touchend', end)
      element.removeEventListener('touchcancel', end)
    }
  }, [zoomTo])

  const flash = (message) => { setToast(message); window.setTimeout(() => setToast(''), 2200) }
  const save = async () => {
    if (isSaved) return flash('Already saved — find it under Saved')
    setBusy('save')
    try { await savePaper(paper, set, member); flash('Saved for offline use') } catch { flash('Couldn’t save. Check your connection.') }
    setBusy('')
  }
  const share = async () => {
    setBusy('share')
    try { await exportPaper(paper, set, member) } catch (error) { if (!/cancel/i.test(error?.message || '')) flash('Couldn’t share this paper') }
    setBusy('')
  }

  const info = docInfo(paper.kind)
  const pageWidth = Math.round(fitWidth * zoom)
  const onVisible = useCallback((number) => setCurrent(number), [])

  return <div className="mv-viewer" role="dialog" aria-modal="true" aria-label={`${info.label}: ${set?.name || paper.name}`}>
    <header className="mv-viewer-bar">
      <button type="button" className="mv-icon" onClick={onClose} aria-label="Back"><ArrowLeft size={22} /></button>
      <div className="mv-viewer-title">
        <strong>{set?.name || paper.name}</strong>
        <small>{[paper.subjectLabel, set?.code || paper.code].filter(Boolean).join(' · ')}</small>
      </div>
      {!locked && <>
        <button type="button" className="mv-icon" onClick={() => requireLogin('download', save)} disabled={busy === 'save'} aria-label={isSaved ? 'Saved on this device' : 'Save for offline use'}>
          {busy === 'save' ? <span className="mv-spinner mv-spinner-small" /> : isSaved ? <Check size={22} /> : <Download size={22} />}
        </button>
        {isNativeApp && <button type="button" className="mv-icon" onClick={() => requireLogin('download', share)} disabled={busy === 'share'} aria-label="Save to phone or share"><Share2 size={21} /></button>}
      </>}
    </header>

    {docs.length > 1 && <div className="mv-doc-switch" role="tablist" aria-label="Document">
      {docs.map((doc) => {
        const item = set[doc.slot]
        return <button key={doc.slot} type="button" role="tab" aria-selected={item.id === paper.id} className={item.id === paper.id ? 'active' : ''} onClick={() => (item.kind === 'solved-question-paper' ? requireLogin('solution', () => setPaper(item)) : setPaper(item))}>
          {!canOpen(item, member) && <Lock size={13} />} {doc.label}
        </button>
      })}
    </div>}

    <div className="mv-viewer-body" ref={scroller}>
      <div className="mv-pages" ref={inner} style={{ width: Math.max(pageWidth + 16, fitWidth + 16) }}>
        {locked || status.state === 'locked' ? <LockedDoc kind={paper.kind} />
          : status.state === 'error' ? <div className="mv-state">
            <h3>This paper didn’t open</h3>
            <p>Check your internet connection and try again. Saved papers open without internet.</p>
            <button type="button" className="mv-button mv-button-primary" onClick={() => setAttempt((value) => value + 1)}><RotateCw size={18} /> Try again</button>
          </div>
            : !pdf ? <div className="mv-state">
              <span className="mv-spinner" />
              <p>{status.progress > 0 && status.progress < 1 ? `Downloading… ${Math.round(status.progress * 100)}%` : 'Opening…'}</p>
              {status.progress > 0 && <div className="mv-progress"><span style={{ width: `${Math.round(status.progress * 100)}%` }} /></div>}
            </div>
              : Array.from({ length: pdf.numPages }, (_, index) => <Page key={index} pdf={pdf} number={index + 1} width={pageWidth} ratio={ratio} onVisible={onVisible} />)}
      </div>
    </div>

    {pdf && <div className="mv-viewer-foot">
      <span className="mv-page-count">{current} / {pdf.numPages}</span>
      <div className="mv-zoom">
        <button type="button" onClick={() => zoomTo(zoom / 1.4)} disabled={zoom <= MIN_ZOOM} aria-label="Zoom out"><Minus size={18} /></button>
        <button type="button" className="mv-zoom-value" onClick={() => zoomTo(1)} aria-label="Fit to width">{Math.round(zoom * 100)}%</button>
        <button type="button" onClick={() => zoomTo(zoom * 1.4)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in"><Plus size={18} /></button>
      </div>
    </div>}
    {toast && <div className="mv-toast" role="status">{toast}</div>}
  </div>
}

function LockedDoc({ kind }) {
  const name = kind === 'solved-question-paper' ? 'Solutions' : kind === 'mark-scheme' ? 'This mark scheme' : 'This paper'
  return <div className="mv-state mv-locked">
    <span className="mv-locked-icon"><Lock size={26} /></span>
    <h3>{name} {kind === 'solved-question-paper' ? 'are' : 'is'} for Gold members</h3>
    <p>Gold members can read every step-by-step solution. Ask for Gold from the Account tab and the institute will switch it on for you.</p>
  </div>
}
