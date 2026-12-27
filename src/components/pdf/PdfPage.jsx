import { useEffect, useRef, useState } from 'react'

// Canvases are drawn at the screen's pixel density (capped so big tablets at high zoom don't run out of memory).
const MAX_CANVAS_WIDTH = 4096

// One page of a PDF.js document, drawn only while it is near the screen. Used by the app's paper viewer and practice activities.
export function PdfPage({ className, pdf, number, width, ratio, onVisible }) {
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

  return <div ref={box} className={className} style={{ width, height: Math.round(width * ratio) }} data-page={number} aria-label={`Page ${number}`} />
}
