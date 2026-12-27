import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { READER_THEMES, type UserPreferences } from '../../types'

export interface PdfEngineHandle {
  prev: () => void
  next: () => void
  goToPage: (page: number) => void
  goToFraction: (fraction: number) => void
  captureSnapshot: () => string | null
}

interface PdfEngineProps {
  blob: Blob
  initialPage: number
  preferences: UserPreferences
  chromeVisible: boolean
  onReady: (totalPages: number) => void
  onPageChange: (page: number, totalPages: number) => void
  onCenterTap: () => void
  onResumeReading: () => void
  onRequestFlip?: (dir: 'next' | 'prev', snapshotUrl?: string | null) => void
  onDragStart?: (dir: 'next' | 'prev', clientX: number, snapshotUrl?: string | null) => void
  onDragMove?: (clientX: number) => void
  onDragEnd?: () => void
  onError: (msg: string) => void
}

interface PdfDocLike {
  numPages: number
  getPage: (n: number) => Promise<{
    getViewport: (opts: { scale: number }) => { width: number; height: number }
    render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => {
      promise: Promise<void>
      cancel: () => void
    }
    cleanup: () => void
  }>
  destroy: () => Promise<void>
}

export const PdfEngine = forwardRef<PdfEngineHandle, PdfEngineProps>(function PdfEngine(
  {
    blob,
    initialPage,
    preferences,
    chromeVisible,
    onReady,
    onPageChange,
    onCenterTap,
    onResumeReading,
    onRequestFlip,
    onDragStart,
    onDragMove,
    onDragEnd,
    onError,
  },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const pdfRef = useRef<PdfDocLike | null>(null)
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null)
  const touchStateRef = useRef<{ startX: number; startY: number; active: boolean; horiz: boolean }>({
    startX: 0,
    startY: 0,
    active: false,
    horiz: false,
  })

  const [numPages, setNumPages] = useState(0)
  const [page, setPage] = useState(Math.max(1, initialPage || 1))
  const [zoom, setZoom] = useState(1.0)

  const callbacksRef = useRef({ onReady, onPageChange, onError })
  callbacksRef.current = { onReady, onPageChange, onError }

  const captureSnapshot = () => {
    try {
      const c = canvasRef.current
      if (!c || c.width === 0 || c.height === 0) return null
      return c.toDataURL('image/jpeg', 0.72)
    } catch {
      return null
    }
  }

  useImperativeHandle(ref, () => ({
    prev: () => setPage((p) => Math.max(1, p - 1)),
    next: () => setPage((p) => Math.min(numPages || p, p + 1)),
    goToPage: (p) => setPage(Math.min(numPages || 1, Math.max(1, p))),
    goToFraction: (fraction) => {
      if (!numPages) return
      setPage(Math.min(numPages, Math.max(1, Math.round(fraction * (numPages - 1)) + 1)))
    },
    captureSnapshot,
  }))

  // Load PDF document
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url
        ).toString()

        const data = await blob.arrayBuffer()
        const doc = (await pdfjs.getDocument({ data }).promise) as unknown as PdfDocLike
        if (cancelled) {
          await doc.destroy()
          return
        }
        pdfRef.current = doc
        setNumPages(doc.numPages)
        const startPage = Math.min(doc.numPages, Math.max(1, initialPage || 1))
        setPage(startPage)
        callbacksRef.current.onReady(doc.numPages)
      } catch (err) {
        if (!cancelled) {
          callbacksRef.current.onError(
            err instanceof Error ? err.message : 'Unable to open this PDF file.'
          )
        }
      }
    }
    void load()
    return () => {
      cancelled = true
      renderTaskRef.current?.cancel()
      void pdfRef.current?.destroy()
      pdfRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob])

  // Refit the page on rotation and fullscreen changes.
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  // Render active page
  useEffect(() => {
    const doc = pdfRef.current
    const canvas = canvasRef.current
    if (!doc || !canvas || !width || !numPages) return

    let cancelled = false
    const render = async () => {
      renderTaskRef.current?.cancel()
      const pdfPage = await doc.getPage(page)
      if (cancelled) return

      const baseViewport = pdfPage.getViewport({ scale: 1 })
      const scale = Math.min(3, (width / baseViewport.width) * zoom)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const viewport = pdfPage.getViewport({ scale: scale * dpr })

      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      canvas.style.width = `${Math.round(viewport.width / dpr)}px`
      canvas.style.height = `${Math.round(viewport.height / dpr)}px`

      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const task = pdfPage.render({ canvasContext: ctx, viewport })
      renderTaskRef.current = task
      try {
        await task.promise
      } catch {
        // cancelled render
      }
      pdfPage.cleanup()
      if (!cancelled) callbacksRef.current.onPageChange(page, numPages)
    }

    void render()
    return () => {
      cancelled = true
      renderTaskRef.current?.cancel()
    }
  }, [page, numPages, zoom, width])

  const palette = READER_THEMES[preferences.theme]
  const filter =
    preferences.theme === 'dark'
      ? 'invert(0.88) hue-rotate(180deg)'
      : preferences.theme === 'oled'
        ? 'invert(0.95) hue-rotate(180deg) contrast(1.08)'
        : preferences.theme === 'sepia'
          ? 'sepia(0.28) brightness(0.97)'
          : 'none'

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full flex-col overflow-auto p-2"
      style={{ backgroundColor: palette.bg }}
      onScroll={onResumeReading}
      onTouchStart={(e) => {
        if (!preferences.pageFlip || e.touches.length !== 1) return
        const t = e.touches[0]
        touchStateRef.current = { startX: t.screenX, startY: t.screenY, active: true, horiz: false }
      }}
      onTouchMove={(e) => {
        const s = touchStateRef.current
        if (!s.active || e.touches.length !== 1) return
        const t = e.touches[0]
        const dx = s.startX - t.screenX
        const dy = s.startY - t.screenY
        if (!s.horiz) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
          if (Math.abs(dx) > Math.abs(dy) * 1.15) {
            s.horiz = true
            const dir = dx >= 0 ? 'next' : 'prev'
            onDragStart?.(dir, s.startX, captureSnapshot())
          } else {
            s.active = false
            return
          }
        }
        if (s.horiz) onDragMove?.(t.screenX)
      }}
      onTouchEnd={() => {
        const s = touchStateRef.current
        if (s.horiz) onDragEnd?.()
        s.active = false
        s.horiz = false
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement
        if (target.closest('button')) return
        const x = e.clientX
        const width = window.innerWidth || 1
        if (x < width * 0.2) {
          if (page > 1) {
            const snap = captureSnapshot()
            if (onRequestFlip) onRequestFlip('prev', snap)
            else setPage((p) => Math.max(1, p - 1))
          }
        } else if (x > width * 0.8) {
          if (page < numPages) {
            const snap = captureSnapshot()
            if (onRequestFlip) onRequestFlip('next', snap)
            else setPage((p) => Math.min(numPages || p, p + 1))
          }
        } else {
          onCenterTap()
        }
      }}
    >
      <canvas
        ref={canvasRef}
        className="m-auto max-w-none shrink-0 rounded-sm shadow-md"
        style={{ filter }}
      />

      {/* Zoom Controls */}
      <div
        className={`fixed right-4 z-30 flex items-center gap-1 rounded-xl border px-2 py-1 shadow-lg backdrop-blur-md ${chromeVisible ? '' : 'invisible'}`}
        style={{
          bottom: 'calc(env(safe-area-inset-bottom) + 4.25rem)',
          backgroundColor: palette.chromeBg,
          borderColor: palette.border,
          color: palette.fg,
        }}
      >
        <button
          onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
          className="rounded-lg p-1.5 hover:opacity-75"
          aria-label="Zoom out"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-[40px] text-center text-[11px] font-medium tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
          className="rounded-lg p-1.5 hover:opacity-75"
          aria-label="Zoom in"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
})
