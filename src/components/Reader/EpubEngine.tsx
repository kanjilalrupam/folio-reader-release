import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react'
import {
  HIGHLIGHT_COLORS,
  READER_THEMES,
  type AnnotationRecord,
  type FontFamilyOption,
  type UserPreferences,
} from '../../types'

export interface TocItem {
  label: string
  href: string
  depth: number
}

export interface EpubSelectionEvent {
  cfi: string
  text: string
  rect: DOMRect
}

export interface EpubRelocateEvent {
  cfi: string | null
  fraction: number
  chapterTitle: string | null
  pageLabel: string
}

function getPageLabel(detail: FoliateRelocateDetail, renderer: FoliateViewElement['renderer']) {
  const printed = detail.pageItem?.label?.trim()
  if (printed) return `Page ${printed}`

  const section = detail.section
  const prefix = section && section.total > 1 ? `Section ${section.current + 1} · ` : ''
  if (renderer?.scrolled) {
    const { start = 0, size = 0, viewSize = 0 } = renderer
    if (size > 0 && viewSize > 0) {
      const total = Math.ceil(viewSize / size)
      const progress = total > 1 ? Math.min(1, start / (viewSize - size)) : 0
      return `${prefix}Page ${1 + Math.round(progress * (total - 1))} of ${total}`
    }
  } else if (renderer?.pages && renderer.pages > 2 && renderer.page != null) {
    // Foliate pads each reflowable section with a blank viewport at each end.
    const total = renderer.pages - 2
    const page = Math.min(total, Math.max(1, renderer.page))
    return `${prefix}Page ${page} of ${total}`
  }
  // Fixed-layout EPUBs have one spine item per page.
  return section ? `Page ${section.current + 1} of ${section.total}` : ''
}

export interface ReaderEngineHandle {
  prev: () => void
  next: () => void
  goToHref: (href: string) => void
  goToCfi: (cfi: string) => void
  goToFraction: (fraction: number) => void
  deselect: () => void
}

interface EpubEngineProps {
  blob: Blob
  fileName: string
  initialCfi: string | null
  preferences: UserPreferences
  annotations: AnnotationRecord[]
  onReady: (toc: TocItem[]) => void
  onRelocate: (event: EpubRelocateEvent) => void
  onSelectText: (selection: EpubSelectionEvent | null) => void
  onCenterTap: () => void
  onResumeReading: () => void
  onRequestFlip?: (dir: 'next' | 'prev') => void
  onDragStart?: (dir: 'next' | 'prev', clientX: number) => void
  onDragMove?: (clientX: number) => void
  onDragEnd?: () => void
  onError: (msg: string) => void
}

function getFontStack(font: FontFamilyOption): string {
  switch (font) {
    case 'serif':
      return "'Lora', Georgia, Cambria, 'Times New Roman', serif"
    case 'sans':
      return "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif"
    case 'dyslexic':
      return "'OpenDyslexic', 'Comic Sans MS', 'Trebuchet MS', sans-serif"
    default:
      return ''
  }
}

function flattenToc(items: unknown[], depth = 0): TocItem[] {
  const out: TocItem[] = []
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as { label?: string; href?: string; subitems?: unknown[] }
    if (item.label && item.href) {
      out.push({ label: item.label.trim(), href: item.href, depth })
    }
    if (Array.isArray(item.subitems) && item.subitems.length > 0) {
      out.push(...flattenToc(item.subitems, depth + 1))
    }
  }
  return out
}

function buildReaderCss(prefs: UserPreferences): string {
  const palette = READER_THEMES[prefs.theme]
  const fontStack = getFontStack(prefs.fontFamily)
  return `
    @namespace epub "http://www.idpf.org/2007/ops";
    html {
      color-scheme: ${prefs.theme === 'dark' || prefs.theme === 'oled' ? 'dark' : 'light'};
    }
    body {
      background: ${palette.bg} !important;
      color: ${palette.fg} !important;
      font-size: ${prefs.fontSize}px !important;
      line-height: ${prefs.lineHeight} !important;
      ${fontStack ? `font-family: ${fontStack} !important;` : ''}
    }
    p, li, blockquote, dd {
      line-height: ${prefs.lineHeight} !important;
      ${fontStack ? `font-family: ${fontStack} !important;` : ''}
    }
    a:link, a:visited {
      color: ${palette.accent} !important;
    }
  `
}

export const EpubEngine = forwardRef<ReaderEngineHandle, EpubEngineProps>(function EpubEngine(
  {
    blob,
    fileName,
    initialCfi,
    preferences,
    annotations,
    onReady,
    onRelocate,
    onSelectText,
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
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<FoliateViewElement | null>(null)
  const prefsRef = useRef(preferences)
  prefsRef.current = preferences

  const annotationsRef = useRef(annotations)
  annotationsRef.current = annotations

  const callbacksRef = useRef({
    onReady,
    onRelocate,
    onSelectText,
    onCenterTap,
    onResumeReading,
    onRequestFlip,
    onDragStart,
    onDragMove,
    onDragEnd,
    onError,
  })
  callbacksRef.current = {
    onReady,
    onRelocate,
    onSelectText,
    onCenterTap,
    onResumeReading,
    onRequestFlip,
    onDragStart,
    onDragMove,
    onDragEnd,
    onError,
  }

  const appliedAnnotationsRef = useRef<Map<string, string>>(new Map())
  const overlayerModRef = useRef<{ highlight?: unknown } | null>(null)

  useImperativeHandle(ref, () => ({
    prev: () => void viewRef.current?.prev?.(),
    next: () => void viewRef.current?.next?.(),
    goToHref: (href) => void viewRef.current?.goTo?.(href),
    goToCfi: (cfi) => void viewRef.current?.goTo?.(cfi),
    goToFraction: (fraction) => void viewRef.current?.goToFraction?.(fraction),
    deselect: () => viewRef.current?.deselect?.(),
  }))

  // Mount and open EPUB inside <foliate-view>
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    let view: FoliateViewElement | null = null

    const handleRelocate = (e: Event) => {
      const detail = (e as CustomEvent<FoliateRelocateDetail>).detail
      // A resize can briefly leave Foliate with no measurable pages.
      if (!detail || !Number.isFinite(detail.fraction)) return
      callbacksRef.current.onRelocate({
        cfi: detail.cfi ?? null,
        fraction: Math.max(0, Math.min(1, detail.fraction)),
        chapterTitle: detail.tocItem?.label?.trim() || null,
        pageLabel: getPageLabel(detail, view?.renderer),
      })
    }

    const handleDrawAnnotation = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          draw?: (fn: unknown, opts?: { color?: string }) => void
          annotation?: { color?: string }
        }>
      ).detail
      if (!detail?.draw || !detail.annotation) return
      const colorKey = (detail.annotation.color || 'yellow') as keyof typeof HIGHLIGHT_COLORS
      const colorHex = HIGHLIGHT_COLORS[colorKey]?.soft || HIGHLIGHT_COLORS.yellow.soft
      const drawHighlight = overlayerModRef.current?.highlight
      if (drawHighlight) {
        try {
          detail.draw(drawHighlight, { color: colorHex })
        } catch {
          // Ignore gracefully if overlayer signature changes
        }
      }
    }

    const handleCreateOverlay = () => {
      if (!view) return
      const highlights = annotationsRef.current.filter((a) => a.type === 'highlight' && a.cfi)
      for (const h of highlights) {
        void view
          .addAnnotation({ value: h.cfi, color: h.color || 'yellow', note: h.note })
          .catch(() => undefined)
      }
    }

    const handleLoad = (e: Event) => {
      const detail = (e as CustomEvent<{ doc?: Document; index?: number }>).detail
      const doc = detail?.doc
      const index = detail?.index ?? 0
      if (!doc || !view) return

      // Apply reader CSS theme & typography
      view.renderer?.setStyles?.(buildReaderCss(prefsRef.current))

      // Keyboard navigation inside EPUB iframe
      doc.addEventListener('keydown', (ke) => {
        if (ke.key === 'ArrowRight' || ke.key === 'PageDown') {
          ke.preventDefault()
          if (prefsRef.current.flowMode === 'paginated' && callbacksRef.current.onRequestFlip) {
            callbacksRef.current.onRequestFlip('next')
          } else {
            void view?.next?.()
          }
        } else if (ke.key === 'ArrowLeft' || ke.key === 'PageUp') {
          ke.preventDefault()
          if (prefsRef.current.flowMode === 'paginated' && callbacksRef.current.onRequestFlip) {
            callbacksRef.current.onRequestFlip('prev')
          } else {
            void view?.prev?.()
          }
        } else if (ke.key === ' ') {
          ke.preventDefault()
          const dir = ke.shiftKey ? 'prev' : 'next'
          if (prefsRef.current.flowMode === 'paginated' && callbacksRef.current.onRequestFlip) {
            callbacksRef.current.onRequestFlip(dir)
          } else if (dir === 'prev') {
            void view?.prev?.()
          } else {
            void view?.next?.()
          }
        }
      })

      // Interactive touchscreen swipe → drives 3D book page-flip leaf live
      let touchStartX = 0
      let touchStartY = 0
      let touchActive = false
      let touchHorizontal = false

      doc.addEventListener(
        'touchstart',
        (te) => {
          if (prefsRef.current.flowMode !== 'paginated' || !prefsRef.current.pageFlip) return
          if (te.touches.length !== 1) return
          const t = te.touches[0]
          touchStartX = t.screenX
          touchStartY = t.screenY
          touchActive = true
          touchHorizontal = false
        },
        { passive: true }
      )

      doc.addEventListener(
        'touchmove',
        (te) => {
          if (!touchActive || te.touches.length !== 1) return
          const sel = doc.defaultView?.getSelection()
          if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
            touchActive = false
            return
          }
          const t = te.touches[0]
          const dx = touchStartX - t.screenX
          const dy = touchStartY - t.screenY
          if (!touchHorizontal) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
            if (Math.abs(dx) > Math.abs(dy) * 1.15) {
              touchHorizontal = true
              callbacksRef.current.onDragStart?.(dx >= 0 ? 'next' : 'prev', touchStartX)
            } else {
              touchActive = false
              return
            }
          }
          if (touchHorizontal) {
            te.stopPropagation()
            if (te.cancelable) te.preventDefault()
            callbacksRef.current.onDragMove?.(t.screenX)
          }
        },
        { passive: false, capture: true }
      )

      doc.addEventListener(
        'touchend',
        (te) => {
          if (!touchActive) return
          touchActive = false
          if (touchHorizontal) {
            touchHorizontal = false
            te.stopPropagation()
            callbacksRef.current.onDragEnd?.()
          }
        },
        { capture: true }
      )

      doc.addEventListener('touchcancel', () => {
        if (touchHorizontal) {
          touchHorizontal = false
          callbacksRef.current.onDragEnd?.()
        }
        touchActive = false
      })

      // Text selection listener for highlights
      const checkSelection = () => {
        const sel = doc.defaultView?.getSelection()
        if (!sel || sel.isCollapsed || !sel.rangeCount) {
          callbacksRef.current.onSelectText(null)
          return
        }
        const text = sel.toString().trim()
        if (!text) {
          callbacksRef.current.onSelectText(null)
          return
        }
        const range = sel.getRangeAt(0)
        let cfi = ''
        try {
          cfi = view?.getCFI?.(index, range) || ''
        } catch {
          cfi = ''
        }
        if (!cfi) return

        const iframeEl = doc.defaultView?.frameElement as HTMLElement | null
        const rawRect = range.getBoundingClientRect()
        const frameRect = iframeEl?.getBoundingClientRect() ?? host.getBoundingClientRect()
        const rect = new DOMRect(
          frameRect.left + rawRect.left,
          frameRect.top + rawRect.top,
          rawRect.width,
          rawRect.height
        )
        callbacksRef.current.onSelectText({ cfi, text, rect })
      }

      doc.addEventListener('mouseup', () => window.setTimeout(checkSelection, 20))
      doc.addEventListener('touchend', () => window.setTimeout(checkSelection, 120))

      // Tap / click zones (left = prev, right = next, center = toggle chrome)
      doc.addEventListener('click', (ce) => {
        const sel = doc.defaultView?.getSelection()
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return
        const target = ce.target as HTMLElement | null
        if (target?.closest('a, button, input')) return

        // The iframe spans the entire chapter. Map clicks to the visible reader.
        const frame = doc.defaultView?.frameElement
        const bounds = host.getBoundingClientRect()
        const x = ce.clientX + (frame?.getBoundingClientRect().left ?? bounds.left) - bounds.left
        const width = bounds.width
        if (prefsRef.current.flowMode === 'paginated') {
          if (x < width * 0.22) {
            if (callbacksRef.current.onRequestFlip) callbacksRef.current.onRequestFlip('prev')
            else void view?.prev?.()
            return
          }
          if (x > width * 0.78) {
            if (callbacksRef.current.onRequestFlip) callbacksRef.current.onRequestFlip('next')
            else void view?.next?.()
            return
          }
        }
        callbacksRef.current.onCenterTap()
      })
    }

    let lastPage: number | undefined
    const handleNavigation = (event: Event) => {
      const { reason } = (event as CustomEvent<FoliateRelocateDetail>).detail
      const page = view?.renderer?.page
      // Foliate also snaps after a stationary tap.
      if (reason === 'scroll' || reason === 'page' || (reason === 'snap' && page !== lastPage)) {
        callbacksRef.current.onResumeReading()
      }
      lastPage = page
    }

    const setup = async () => {
      try {
        const [, overlayerMod] = await Promise.all([
          import('foliate-js/view.js'),
          import('foliate-js/overlayer.js'),
        ])
        overlayerModRef.current = overlayerMod.Overlayer
        if (cancelled) return

        view = document.createElement('foliate-view') as FoliateViewElement
        view.style.width = '100%'
        view.style.height = '100%'
        view.style.display = 'block'

        view.addEventListener('relocate', handleRelocate)
        view.addEventListener('load', handleLoad)
        view.addEventListener('draw-annotation', handleDrawAnnotation)
        view.addEventListener('create-overlay', handleCreateOverlay)

        host.innerHTML = ''
        host.appendChild(view)
        viewRef.current = view

        const file =
          blob instanceof File
            ? blob
            : new File([blob], fileName || 'book.epub', { type: 'application/epub+zip' })

        await view.open(file)
        if (cancelled) return
        view.renderer?.addEventListener('relocate', handleNavigation)

        // Configure flow & spread (responsive margins/gap for mobile vs desktop)
        const isCompact = window.innerWidth < 640
        const marginPx = isCompact
          ? Math.min(16, Math.max(10, Math.round(prefsRef.current.marginHorizontal * 0.4)))
          : Math.max(12, prefsRef.current.marginHorizontal)
        const gapPct = isCompact
          ? 4
          : Math.min(12, Math.max(4, Math.round(prefsRef.current.marginHorizontal / 8)))
        view.renderer?.setAttribute(
          'flow',
          prefsRef.current.flowMode === 'scrolled' ? 'scrolled' : 'paginated'
        )
        view.renderer?.setAttribute('gap', `${gapPct}%`)
        view.renderer?.setAttribute('margin', `${marginPx}px`)
        view.renderer?.setAttribute('max-inline-size', '680px')
        view.renderer?.setAttribute(
          'max-column-count',
          isCompact || prefsRef.current.spreadMode === 'single' ? '1' : '2'
        )
        view.renderer?.setStyles?.(buildReaderCss(prefsRef.current))

        await view.init({
          lastLocation: initialCfi || undefined,
          showTextStart: !initialCfi,
        })

        const toc = Array.isArray(view.book?.toc) ? flattenToc(view.book.toc) : []
        callbacksRef.current.onReady(toc)
      } catch (err) {
        if (!cancelled) {
          callbacksRef.current.onError(
            err instanceof Error ? err.message : 'Unable to open this EPUB file.'
          )
        }
      }
    }

    void setup()

    return () => {
      cancelled = true
      if (view) {
        view.renderer?.removeEventListener('relocate', handleNavigation)
        view.removeEventListener('relocate', handleRelocate)
        view.removeEventListener('load', handleLoad)
        view.removeEventListener('draw-annotation', handleDrawAnnotation)
        view.removeEventListener('create-overlay', handleCreateOverlay)
        view.close?.()
        view.remove()
      }
      viewRef.current = null
      appliedAnnotationsRef.current.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob, fileName])

  // Apply preference updates live
  useEffect(() => {
    const view = viewRef.current
    if (!view?.renderer) return
    const isCompact = window.innerWidth < 640
    const marginPx = isCompact
      ? Math.min(16, Math.max(10, Math.round(preferences.marginHorizontal * 0.4)))
      : Math.max(12, preferences.marginHorizontal)
    const gapPct = isCompact
      ? 4
      : Math.min(12, Math.max(4, Math.round(preferences.marginHorizontal / 8)))
    view.renderer.setAttribute('flow', preferences.flowMode === 'scrolled' ? 'scrolled' : 'paginated')
    view.renderer.setAttribute('gap', `${gapPct}%`)
    view.renderer.setAttribute('margin', `${marginPx}px`)
    view.renderer.setAttribute('max-inline-size', '680px')
    view.renderer.setAttribute(
      'max-column-count',
      isCompact || preferences.spreadMode === 'single' ? '1' : '2'
    )
    view.renderer.setStyles?.(buildReaderCss(preferences))
  }, [preferences])

  // Sync highlight annotations into foliate-view
  useEffect(() => {
    const view = viewRef.current
    if (!view?.addAnnotation || !view?.deleteAnnotation) return
    const highlights = annotations.filter((a) => a.type === 'highlight' && a.cfi)
    const nextMap = new Map<string, string>()

    for (const h of highlights) {
      nextMap.set(h.cfi, h.color || 'yellow')
      if (appliedAnnotationsRef.current.get(h.cfi) !== (h.color || 'yellow')) {
        void view
          .addAnnotation({ value: h.cfi, color: h.color || 'yellow', note: h.note })
          .catch(() => undefined)
      }
    }

    for (const [oldCfi] of appliedAnnotationsRef.current.entries()) {
      if (!nextMap.has(oldCfi)) {
        void view.deleteAnnotation({ value: oldCfi }).catch(() => undefined)
      }
    }

    appliedAnnotationsRef.current = nextMap
  }, [annotations])

  return (
    <div
      ref={hostRef}
      onClick={onCenterTap}
      className="h-full w-full overflow-hidden"
      style={{ backgroundColor: READER_THEMES[preferences.theme].bg }}
    />
  )
})
