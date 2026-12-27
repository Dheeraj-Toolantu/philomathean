import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { Download, Minus, Plus } from 'lucide-react'
import { PdfPage } from '../components/pdf/PdfPage'

GlobalWorkerOptions.workerSrc = workerUrl

const MIN_ZOOM = 1
const MAX_ZOOM = 4

// Shows a PDF activity on the page itself: phones often can't show a PDF inside a website on their own.
export default function PdfViewer({ bytes, name }) {
  const [loaded, setLoaded] = useState(null)
  const [failed, setFailed] = useState(false)
  const [width, setWidth] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [current, setCurrent] = useState(1)
  const scroller = useRef(null)
  useEffect(() => {
    let cancelled = false
    // PDF.js takes over the bytes it is given, so it gets a copy.
    const task = getDocument({ data: bytes.slice(), isEvalSupported: false })
    task.promise.then(async (pdf) => {
      const first = (await pdf.getPage(1)).getViewport({ scale: 1 })
      if (!cancelled) setLoaded({ pdf, ratio: first.height / first.width })
    }).catch((error) => { if (!cancelled) { console.error('PDF could not be shown:', error); setFailed(true) } })
    return () => { cancelled = true; task.destroy() }
  }, [bytes])
  useLayoutEffect(() => {
    const element = scroller.current
    const observer = new ResizeObserver(() => setWidth(Math.min(element.clientWidth - 16, 1000)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const onVisible = useCallback((number) => setCurrent(number), [])
  const download = () => {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
    Object.assign(document.createElement('a'), { href: url, download: `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'activity'}.pdf` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  return <>
    <div className="act-pdf" ref={scroller} tabIndex={0} aria-label={`${name} (PDF)`}>
      {failed ? <p className="st-muted-box" role="alert">This PDF can’t be shown here. Download it to open it on your device.</p>
        : !loaded ? <div className="st-dash-loading" aria-busy="true"><span className="st-spinner" /> Opening the PDF…</div>
          : <div className="act-pdf-pages">{Array.from({ length: loaded.pdf.numPages }, (_, index) => <PdfPage className="act-pdf-page" key={index} pdf={loaded.pdf} number={index + 1} width={Math.round(width * zoom)} ratio={loaded.ratio} onVisible={onVisible} />)}</div>}
    </div>
    <div className="act-pdf-tools">
      {loaded && <><button type="button" onClick={() => setZoom(Math.max(MIN_ZOOM, zoom / 1.4))} disabled={zoom <= MIN_ZOOM} aria-label="Zoom out"><Minus size={16} /></button>
        <span>{current} / {loaded.pdf.numPages}</span>
        <button type="button" onClick={() => setZoom(Math.min(MAX_ZOOM, zoom * 1.4))} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in"><Plus size={16} /></button></>}
      <button type="button" onClick={download}><Download size={16} /> Download</button>
    </div>
  </>
}
