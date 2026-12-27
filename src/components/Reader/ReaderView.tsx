import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  Highlighter,
  List,
  Loader2,
  Maximize,
  Minimize,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import { getDeviceId } from '../../lib/device'
import { exportAnnotationsJson, exportAnnotationsMarkdown } from '../../lib/export'
import { trackEvent } from '../../lib/supabase'
import {
  addAnnotation,
  deleteAnnotation,
  getOrDownloadBookBlob,
  saveBookProgress,
  startHistorySession,
  subscribeAnnotations,
  updateAnnotationNote,
  updateHistorySession,
} from '../../lib/repository'
import { useAppStore } from '../../store/useAppStore'
import {
  HIGHLIGHT_COLORS,
  READER_THEMES,
  type AnnotationRecord,
  type BookRecord,
  type FontFamilyOption,
  type HighlightColor,
  type ReaderTheme,
} from '../../types'
import {
  EpubEngine,
  type EpubSelectionEvent,
  type ReaderEngineHandle,
  type TocItem,
} from './EpubEngine'
import { PdfEngine, type PdfEngineHandle } from './PdfEngine'
import { BookFlipOverlay, type FlipDirection } from './BookFlipOverlay'
import { usePageFlip } from './usePageFlip'

interface ReaderViewProps {
  book: BookRecord
  onClose: () => void
  onPrefsChanged: () => void
}

export function ReaderView({ book, onClose, onPrefsChanged }: ReaderViewProps) {
  const user = useAppStore((s) => s.user)
  const preferences = useAppStore((s) => s.preferences)
  const updatePreference = useAppStore((s) => s.updatePreference)
  const addToast = useAppStore((s) => s.addToast)

  const epubRef = useRef<ReaderEngineHandle | null>(null)
  const pdfRef = useRef<PdfEngineHandle | null>(null)

  const [blob, setBlob] = useState<Blob | null>(null)
  const [loadMessage, setLoadMessage] = useState('Opening book…')
  const [error, setError] = useState<string | null>(null)

  const readerRef = useRef<HTMLDivElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [chromeVisible, setChromeVisible] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState<'toc' | 'annotations' | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const [toc, setToc] = useState<TocItem[]>([])
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>([])
  const [selection, setSelection] = useState<EpubSelectionEvent | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [showNoteInput, setShowNoteInput] = useState(false)

  const [fraction, setFraction] = useState(book.progress.fraction)
  const [chapterTitle, setChapterTitle] = useState<string | null>(book.progress.chapterTitle)
  const [currentCfi, setCurrentCfi] = useState<string | null>(book.progress.cfi)
  const [currentPage, setCurrentPage] = useState<number>(book.progress.page ?? 1)
  const [totalPages, setTotalPages] = useState<number>(0)
  const [epubPageLabel, setEpubPageLabel] = useState('')
  const pageLabel =
    book.format === 'epub'
      ? epubPageLabel
      : totalPages > 0
        ? `Page ${currentPage} of ${totalPages}`
        : ''

  const historyIdRef = useRef<string | null>(null)
  const sessionStartRef = useRef<number>(Date.now())
  const latestProgressRef = useRef({
    cfi: book.progress.cfi,
    page: book.progress.page,
    fraction: book.progress.fraction,
    chapterTitle: book.progress.chapterTitle,
  })
  const saveTimerRef = useRef<number | null>(null)
  const conflictShownRef = useRef<boolean>(false)

  const palette = READER_THEMES[preferences.theme]

  const resumeReading = useCallback(() => {
    setSettingsOpen(false)
    setChromeVisible(false)
  }, [])

  useEffect(() => {
    const syncFullscreen = () => setFullscreen(document.fullscreenElement === readerRef.current)
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])

  const toggleFullscreen = async () => {
    try {
      if (fullscreen) await document.exitFullscreen()
      else await readerRef.current?.requestFullscreen()
      resumeReading()
    } catch {
      addToast({ text: 'Fullscreen is unavailable in this browser.', type: 'warning' })
    }
  }

  // Track whether the viewport renders a two-page open-book spread (EPUB desktop)
  const [isWideLandscape, setIsWideLandscape] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024 && window.innerWidth > window.innerHeight
  )
  useEffect(() => {
    const update = () => {
      setIsWideLandscape(window.innerWidth >= 1024 && window.innerWidth > window.innerHeight)
    }
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const isSpread =
    book.format === 'epub' &&
    preferences.flowMode === 'paginated' &&
    (preferences.spreadMode === 'double' ||
      (preferences.spreadMode === 'auto' && isWideLandscape))

  const flipEnabled =
    preferences.pageFlip && (book.format === 'pdf' || preferences.flowMode === 'paginated')

  const executePageTurn = useCallback(
    (dir: FlipDirection) => {
      resumeReading()
      if (book.format === 'epub') {
        if (dir === 'next') epubRef.current?.next()
        else epubRef.current?.prev()
      } else {
        if (dir === 'next') pdfRef.current?.next()
        else pdfRef.current?.prev()
      }
    },
    [book.format, resumeReading]
  )

  const {
    flipMeta,
    subscribeProgress,
    triggerFlip,
    startDrag,
    moveDrag,
    endDrag,
    consumeSuppressedClick,
  } = usePageFlip({
    enabled: flipEnabled,
    isSpread,
    onTurn: executePageTurn,
  })

  const handleCenterTap = () => {
    if (consumeSuppressedClick()) return
    if (settingsOpen) setSettingsOpen(false)
    else setChromeVisible((visible) => !visible)
  }

  const turnWithFlip = useCallback(
    (dir: FlipDirection, explicitSnapshot?: string | null) => {
      const snap =
        explicitSnapshot !== undefined
          ? explicitSnapshot
          : book.format === 'pdf'
            ? pdfRef.current?.captureSnapshot()
            : null
      triggerFlip(dir, snap)
    },
    [book.format, triggerFlip]
  )

  const handleEdgeMouseDragStart = useCallback(
    (dir: FlipDirection, clientX: number) => {
      const snap = book.format === 'pdf' ? pdfRef.current?.captureSnapshot() : null
      startDrag(dir, clientX, snap)
      const onMove = (me: MouseEvent) => moveDrag(me.clientX)
      const onUp = () => {
        endDrag()
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [book.format, startDrag, moveDrag, endDrag]
  )

  // Load book binary from IndexedDB (or download once from Firebase Storage)
  useEffect(() => {
    let active = true
    setBlob(null)
    setError(null)
    setLoadMessage(book.cachedLocally ? 'Opening local copy…' : 'Downloading from cloud…')

    getOrDownloadBookBlob(book, (label) => {
      if (active) setLoadMessage(label)
    })
      .then((b) => {
        if (active) setBlob(b)
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load book.')
        }
      })
    return () => {
      active = false
    }
  }, [book.id, book.storagePath, book.cachedLocally])

  // Subscribe to annotations & start reading history session (guarded against React StrictMode double-mount)
  const historyStartedForRef = useRef<string | null>(null)
  useEffect(() => {
    if (!user) return
    const unsub = subscribeAnnotations(user, book.id, setAnnotations)
    if (historyStartedForRef.current !== book.id) {
      historyStartedForRef.current = book.id
      sessionStartRef.current = Date.now()
      void startHistorySession(user, book).then((id) => {
        historyIdRef.current = id
      })
    }

    return () => {
      unsub()
    }
  }, [user, book.id])

  // Flush progress & history on unmount or tab hide
  const flushProgress = useCallback(() => {
    if (!user) return
    const p = latestProgressRef.current
    void saveBookProgress(user, book.id, p)
    if (historyIdRef.current) {
      const durationSeconds = Math.max(0, Math.round((Date.now() - sessionStartRef.current) / 1000))
      void updateHistorySession(user, historyIdRef.current, {
        chapterTitle: p.chapterTitle,
        fraction: p.fraction,
        durationSeconds,
      })
    }
  }, [user, book.id])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushProgress()
    }
    window.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flushProgress)
    return () => {
      window.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flushProgress)
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      flushProgress()
    }
  }, [flushProgress])

  // Cross-device progress conflict prompt (if another device pushed a newer position > 3% away)
  useEffect(() => {
    if (conflictShownRef.current) return
    const myDevice = getDeviceId()
    if (
      book.progress.deviceId !== myDevice &&
      book.progress.updatedAt > sessionStartRef.current + 4000 &&
      Math.abs(book.progress.fraction - latestProgressRef.current.fraction) > 0.03
    ) {
      conflictShownRef.current = true
      const pct = Math.round(book.progress.fraction * 100)
      addToast({
        text: `Synced from another device (${pct}%).`,
        type: 'info',
        action: {
          label: `Jump to ${pct}%`,
          onClick: () => {
            if (book.format === 'epub' && book.progress.cfi) {
              epubRef.current?.goToCfi(book.progress.cfi)
            } else if (book.format === 'pdf' && book.progress.page) {
              pdfRef.current?.goToPage(book.progress.page)
            }
          },
        },
      })
    }
  }, [book.progress, book.format, addToast])

  // Browser / Android hardware Back button closes the book back to Library instead of leaving the app
  const closedByPopRef = useRef(false)
  useEffect(() => {
    window.history.pushState({ folioReader: book.id }, '')
    const onPopState = () => {
      closedByPopRef.current = true
      onClose()
    }
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id])

  const handleBackToLibrary = useCallback(() => {
    flushProgress()
    if (!closedByPopRef.current && (window.history.state as { folioReader?: string } | null)?.folioReader) {
      closedByPopRef.current = true
      window.history.back()
    } else {
      onClose()
    }
  }, [flushProgress, onClose])

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(null)
        else if (settingsOpen) setSettingsOpen(false)
        else if (selection) setSelection(null)
        else if (!document.fullscreenElement) handleBackToLibrary()
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault()
        turnWithFlip('next')
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        turnWithFlip('prev')
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [drawerOpen, settingsOpen, selection, handleBackToLibrary, turnWithFlip])

  const scheduleSave = useCallback(
    (next: {
      cfi: string | null
      page: number | null
      fraction: number
      chapterTitle: string | null
    }) => {
      latestProgressRef.current = next
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = window.setTimeout(() => {
        flushProgress()
      }, 1800)
    },
    [flushProgress]
  )

  const handleToggleBookmark = async () => {
    if (!user) return
    const locKey = book.format === 'pdf' ? `page-${currentPage}` : currentCfi || ''
    if (!locKey) return

    const existing = annotations.find((a) => a.type === 'bookmark' && a.cfi === locKey)
    if (existing) {
      await deleteAnnotation(user, book.id, existing.id)
      addToast({ text: 'Bookmark removed.', type: 'info' })
    } else {
      await addAnnotation(user, book.id, {
        type: 'bookmark',
        color: null,
        cfi: locKey,
        page: book.format === 'pdf' ? currentPage : null,
        excerpt: chapterTitle || `${Math.round(fraction * 100)}% through book`,
        note: '',
        chapterTitle,
      })
      trackEvent('bookmark_toggled', { action: 'add', format: book.format })
      addToast({ text: 'Bookmark added.', type: 'success' })
    }
  }

  const handleCreateHighlight = async (color: HighlightColor) => {
    if (!user || !selection) return
    await addAnnotation(user, book.id, {
      type: 'highlight',
      color,
      cfi: selection.cfi,
      page: null,
      excerpt: selection.text,
      note: noteDraft.trim(),
      chapterTitle,
    })
    trackEvent('highlight_created', { color, hasNote: noteDraft.trim().length > 0 })
    setSelection(null)
    setNoteDraft('')
    setShowNoteInput(false)
    epubRef.current?.deselect()
    addToast({ text: 'Highlight saved.', type: 'success' })
  }

  const isBookmarked = annotations.some(
    (a) =>
      a.type === 'bookmark' &&
      (book.format === 'pdf' ? a.cfi === `page-${currentPage}` : Boolean(currentCfi && a.cfi === currentCfi))
  )

  const handlePref = <K extends keyof typeof preferences>(key: K, val: (typeof preferences)[K]) => {
    updatePreference(key, val)
    onPrefsChanged()
  }

  return (
    <div
      ref={readerRef}
      className="safe-top safe-bottom fixed inset-0 z-40 flex flex-col overflow-hidden select-none"
      style={{ backgroundColor: palette.bg, color: palette.fg }}
    >
      {/* Top Reader Chrome */}
      <header
        className={`safe-top fixed left-0 right-0 top-0 z-30 border-b backdrop-blur-md transition-[transform,visibility] duration-200 motion-reduce:transition-none ${
          chromeVisible ? 'translate-y-0' : 'invisible -translate-y-full'
        }`}
        style={{ backgroundColor: palette.chromeBg, borderColor: palette.border }}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={handleBackToLibrary}
              className="inline-flex flex-shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium hover:bg-black/5"
              aria-label="Back to library"
              title="Back to Library (Esc)"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold leading-tight">{book.title}</h1>
              <p className="truncate text-[11px]" style={{ color: palette.muted }}>
                {book.format === 'pdf' ? book.author : chapterTitle || book.author}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {document.fullscreenEnabled && (
              <button
                onClick={() => void toggleFullscreen()}
                className="rounded-lg p-2 hover:bg-black/5"
                title={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              >
                {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            )}
            {book.format === 'epub' && (
              <button
                onClick={() => {
                  setSettingsOpen(false)
                  setDrawerOpen(drawerOpen === 'toc' ? null : 'toc')
                }}
                className="rounded-lg p-2 hover:bg-black/5"
                title="Table of contents"
                aria-label="Table of contents"
              >
                <List className="h-4 w-4" />
              </button>
            )}
            <button
              onClick={() => {
                setSettingsOpen(false)
                setDrawerOpen(drawerOpen === 'annotations' ? null : 'annotations')
              }}
              className="rounded-lg p-2 hover:bg-black/5"
              title="Highlights & bookmarks"
              aria-label="Highlights and bookmarks"
            >
              <Highlighter className="h-4 w-4" />
            </button>
            <button
              onClick={() => void handleToggleBookmark()}
              className="rounded-lg p-2 hover:bg-black/5"
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
              aria-label="Toggle bookmark"
            >
              <Bookmark
                className="h-4 w-4"
                fill={isBookmarked ? palette.accent : 'none'}
                stroke={isBookmarked ? palette.accent : 'currentColor'}
              />
            </button>
            <button
              onClick={() => {
                setDrawerOpen(null)
                setSettingsOpen((v) => !v)
              }}
              className="rounded-lg p-2 hover:bg-black/5"
              title="Appearance & typography"
              aria-label="Appearance settings"
            >
              <Type className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Overlay controls so tapping never repaginates the book. */}
      <div className="relative min-h-0 w-full flex-1 overflow-hidden">
        {error ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <p className="max-w-sm text-sm font-medium text-red-500">{error}</p>
            <button
              onClick={handleBackToLibrary}
              className="mt-4 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Back to Library
            </button>
          </div>
        ) : !blob ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6">
            <Loader2 className="h-7 w-7 animate-spin" style={{ color: palette.accent }} />
            <p className="text-xs font-medium" style={{ color: palette.muted }}>
              {loadMessage}
            </p>
            <button onClick={handleBackToLibrary} className="p-2 text-xs font-medium">
              Back to Library
            </button>
          </div>
        ) : book.format === 'epub' ? (
          <EpubEngine
            ref={epubRef}
            blob={blob}
            fileName={`${book.title}.epub`}
            initialCfi={book.progress.cfi}
            preferences={preferences}
            annotations={annotations}
            onReady={setToc}
            onRelocate={(ev) => {
              setFraction(ev.fraction)
              setEpubPageLabel(ev.pageLabel)
              if (ev.cfi) setCurrentCfi(ev.cfi)
              if (ev.chapterTitle) setChapterTitle(ev.chapterTitle)
              scheduleSave({
                cfi: ev.cfi,
                page: null,
                fraction: ev.fraction,
                chapterTitle: ev.chapterTitle,
              })
            }}
            onSelectText={(sel) => {
              setSelection(sel)
              if (!sel) {
                setShowNoteInput(false)
                setNoteDraft('')
              }
            }}
            onCenterTap={handleCenterTap}
            onResumeReading={resumeReading}
            onRequestFlip={(dir) => turnWithFlip(dir)}
            onDragStart={(dir, x) => startDrag(dir, x)}
            onDragMove={moveDrag}
            onDragEnd={endDrag}
            onError={setError}
          />
        ) : (
          <PdfEngine
            ref={pdfRef}
            blob={blob}
            initialPage={book.progress.page ?? 1}
            preferences={preferences}
            chromeVisible={chromeVisible}
            onReady={setTotalPages}
            onPageChange={(p, total) => {
              setCurrentPage(p)
              setTotalPages(total)
              const frac = total > 1 ? (p - 1) / (total - 1) : 1
              setFraction(frac)
              const ch = `Page ${p} of ${total}`
              setChapterTitle(ch)
              scheduleSave({ cfi: null, page: p, fraction: frac, chapterTitle: ch })
            }}
            onCenterTap={handleCenterTap}
            onResumeReading={resumeReading}
            onRequestFlip={(dir, snap) => turnWithFlip(dir, snap)}
            onDragStart={(dir, x, snap) => startDrag(dir, x, snap)}
            onDragMove={moveDrag}
            onDragEnd={endDrag}
            onError={setError}
          />
        )}

        {/* 3D Physical Book Spine, Corner Curl & Page-Flip Overlay */}
        {blob && !error && (
          <BookFlipOverlay
            theme={preferences.theme}
            enabled={flipEnabled}
            isSpread={isSpread}
            flipMeta={flipMeta}
            subscribeProgress={subscribeProgress}
            snapshotFilter={
              book.format === 'pdf'
                ? preferences.theme === 'dark'
                  ? 'invert(0.88) hue-rotate(180deg)'
                  : preferences.theme === 'oled'
                    ? 'invert(0.95) hue-rotate(180deg) contrast(1.08)'
                    : preferences.theme === 'sepia'
                      ? 'sepia(0.28) brightness(0.97)'
                      : 'none'
                : undefined
            }
            onEdgeDragStart={(dir, x) => handleEdgeMouseDragStart(dir, x)}
            onCornerClick={(dir) => {
              if (consumeSuppressedClick()) return
              turnWithFlip(dir)
            }}
          />
        )}
      </div>

      {blob && !error && (
        <button
          type="button"
          className={`z-20 h-7 shrink-0 self-center truncate px-4 text-xs font-medium tabular-nums ${
            isSpread && isWideLandscape ? 'ml-[50%] max-w-[45%]' : 'max-w-full'
          } ${chromeVisible ? 'invisible' : ''}`}
          style={{ color: palette.muted }}
          onClick={handleCenterTap}
          aria-label={pageLabel ? `${pageLabel}. Show reading controls` : 'Show reading controls'}
        >
          {pageLabel}
        </button>
      )}

      {/* Text Selection Highlight Popover */}
      {selection && (
        <div
          className="fixed z-50 w-64 rounded-2xl border p-2.5 shadow-2xl"
          style={{
            backgroundColor: palette.chromeBg,
            borderColor: palette.border,
            left: `${Math.min(Math.max(12, selection.rect.left), window.innerWidth - 270)}px`,
            top: `${Math.max(64, selection.rect.top - (showNoteInput ? 132 : 56))}px`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((color) => (
                <button
                  key={color}
                  onClick={() => void handleCreateHighlight(color)}
                  className="h-6 w-6 rounded-full border-2 border-white/80 shadow transition hover:scale-110"
                  style={{ backgroundColor: HIGHLIGHT_COLORS[color].hex }}
                  title={`Highlight ${HIGHLIGHT_COLORS[color].label}`}
                  aria-label={`Highlight ${HIGHLIGHT_COLORS[color].label}`}
                />
              ))}
            </div>
            <button
              onClick={() => setShowNoteInput((v) => !v)}
              className="rounded-lg px-2 py-1 text-[11px] font-medium hover:bg-black/10"
            >
              {showNoteInput ? 'Hide' : '+ Note'}
            </button>
          </div>
          {showNoteInput && (
            <div className="mt-2 space-y-1.5">
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write a note, then tap a color…"
                className="w-full resize-none rounded-lg border bg-white/90 p-2 text-xs text-stone-900 outline-none"
              />
            </div>
          )}
        </div>
      )}

      {/* Typography & Theme Panel */}
      {settingsOpen && (
        <div
          className="fixed right-3 top-16 z-40 w-[calc(100vw-1.5rem)] max-w-xs rounded-2xl border p-4 shadow-2xl backdrop-blur-lg"
          style={{ backgroundColor: palette.chromeBg, borderColor: palette.border }}
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: palette.muted }}>
              Appearance
            </h3>
            <button onClick={() => setSettingsOpen(false)} className="rounded p-1 hover:bg-black/10">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-4 text-xs">
            {/* Themes */}
            <div className="grid grid-cols-4 gap-1.5">
              {(Object.keys(READER_THEMES) as ReaderTheme[]).map((t) => (
                <button
                  key={t}
                  onClick={() => handlePref('theme', t)}
                  className={`rounded-xl border-2 py-2 text-[11px] font-medium transition ${
                    preferences.theme === t ? 'border-amber-500 ring-1 ring-amber-500' : 'border-transparent'
                  }`}
                  style={{
                    backgroundColor: READER_THEMES[t].bg,
                    color: READER_THEMES[t].fg,
                    boxShadow: 'inset 0 0 0 1px rgba(120,120,120,0.22)',
                  }}
                >
                  {READER_THEMES[t].name}
                </button>
              ))}
            </div>

            {book.format === 'epub' && (
              <>
                {/* Font Family */}
                <div>
                  <label className="mb-1.5 block text-[11px] font-medium" style={{ color: palette.muted }}>
                    Font
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['publisher', 'Publisher'],
                        ['serif', 'Serif'],
                        ['sans', 'Sans'],
                        ['dyslexic', 'Dyslexic'],
                      ] as Array<[FontFamilyOption, string]>
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => handlePref('fontFamily', key)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                          preferences.fontFamily === key ? 'border-amber-500 bg-amber-500/15' : ''
                        }`}
                        style={{ borderColor: preferences.fontFamily === key ? palette.accent : palette.border }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Font Size */}
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span style={{ color: palette.muted }}>Font size</span>
                    <span className="font-semibold tabular-nums">{preferences.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={13}
                    max={32}
                    value={preferences.fontSize}
                    onChange={(e) => handlePref('fontSize', Number(e.target.value))}
                    className="w-full accent-amber-600"
                  />
                </div>

                {/* Line Height */}
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span style={{ color: palette.muted }}>Line spacing</span>
                    <span className="font-semibold tabular-nums">{preferences.lineHeight.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={1.2}
                    max={2.2}
                    step={0.05}
                    value={preferences.lineHeight}
                    onChange={(e) => handlePref('lineHeight', Number(e.target.value))}
                    className="w-full accent-amber-600"
                  />
                </div>

                {/* Margins */}
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span style={{ color: palette.muted }}>Margins</span>
                    <span className="font-semibold tabular-nums">{preferences.marginHorizontal}px</span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={120}
                    step={4}
                    value={preferences.marginHorizontal}
                    onChange={(e) => handlePref('marginHorizontal', Number(e.target.value))}
                    className="w-full accent-amber-600"
                  />
                </div>

                {/* Flow Mode */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => handlePref('flowMode', 'paginated')}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                      preferences.flowMode === 'paginated' ? 'border-amber-500 bg-amber-500/15' : ''
                    }`}
                    style={{
                      borderColor: preferences.flowMode === 'paginated' ? palette.accent : palette.border,
                    }}
                  >
                    Paginated
                  </button>
                  <button
                    onClick={() => handlePref('flowMode', 'scrolled')}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                      preferences.flowMode === 'scrolled' ? 'border-amber-500 bg-amber-500/15' : ''
                    }`}
                    style={{
                      borderColor: preferences.flowMode === 'scrolled' ? palette.accent : palette.border,
                    }}
                  >
                    Scroll
                  </button>
                </div>

                {preferences.flowMode === 'paginated' && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['auto', 'single', 'double'] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => handlePref('spreadMode', mode)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-medium capitalize ${
                          preferences.spreadMode === mode ? 'border-amber-500 bg-amber-500/15' : ''
                        }`}
                        style={{
                          borderColor: preferences.spreadMode === mode ? palette.accent : palette.border,
                        }}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Physical Book Page-Flip Animation Toggle */}
            {(book.format === 'pdf' || preferences.flowMode === 'paginated') && (
              <div
                className="flex items-center justify-between border-t pt-3"
                style={{ borderColor: palette.border }}
              >
                <div>
                  <div className="text-xs font-medium">Page flip effect</div>
                  <div className="text-[10px]" style={{ color: palette.muted }}>
                    3D book turn on tap, swipe &amp; keys
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Page flip effect"
                  aria-checked={preferences.pageFlip}
                  onClick={() => handlePref('pageFlip', !preferences.pageFlip)}
                  className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                    preferences.pageFlip ? 'bg-amber-600' : 'bg-stone-400/50'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                      preferences.pageFlip ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Slide-out Drawer: TOC / Annotations */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
          <div className="flex-1" onClick={() => setDrawerOpen(null)} />
          <aside
            className="flex h-full w-full max-w-sm flex-col border-l shadow-2xl"
            style={{ backgroundColor: palette.bg, borderColor: palette.border }}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ borderColor: palette.border }}
            >
              <h2 className="text-sm font-semibold">
                {drawerOpen === 'toc' ? 'Table of Contents' : 'Highlights & Bookmarks'}
              </h2>
              <button
                onClick={() => setDrawerOpen(null)}
                className="rounded-lg p-1.5 hover:bg-black/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {drawerOpen === 'toc' ? (
              <div className="flex-1 overflow-y-auto p-2">
                {toc.length === 0 ? (
                  <p className="p-4 text-xs" style={{ color: palette.muted }}>
                    No table of contents found in this book.
                  </p>
                ) : (
                  toc.map((item, i) => (
                    <button
                      key={`${item.href}-${i}`}
                      onClick={() => {
                        epubRef.current?.goToHref(item.href)
                        setDrawerOpen(null)
                        resumeReading()
                      }}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs transition hover:bg-black/5"
                      style={{ paddingLeft: `${12 + Math.min(item.depth, 4) * 14}px` }}
                    >
                      {item.label}
                    </button>
                  ))
                )}
              </div>
            ) : (
              <>
                <div
                  className="flex items-center gap-2 border-b px-4 py-2"
                  style={{ borderColor: palette.border }}
                >
                  <button
                    onClick={() => {
                      trackEvent('notes_exported', { format: 'markdown' })
                      exportAnnotationsMarkdown(book, annotations)
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5"
                    style={{ borderColor: palette.border }}
                  >
                    <Download className="h-3 w-3" />
                    Markdown
                  </button>
                  <button
                    onClick={() => {
                      trackEvent('notes_exported', { format: 'json' })
                      exportAnnotationsJson(book, annotations)
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5"
                    style={{ borderColor: palette.border }}
                  >
                    <Download className="h-3 w-3" />
                    JSON
                  </button>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
                  {annotations.length === 0 ? (
                    <p className="p-4 text-center text-xs" style={{ color: palette.muted }}>
                      Select text in an EPUB to highlight &amp; add notes, or tap the bookmark icon.
                    </p>
                  ) : (
                    annotations.map((ann) => (
                      <div
                        key={ann.id}
                        className="rounded-xl border p-3 text-xs"
                        style={{ borderColor: palette.border }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            onClick={() => {
                              if (book.format === 'pdf' && ann.page) {
                                pdfRef.current?.goToPage(ann.page)
                              } else if (book.format === 'epub' && ann.cfi) {
                                epubRef.current?.goToCfi(ann.cfi)
                              }
                              setDrawerOpen(null)
                              resumeReading()
                            }}
                            className="flex-1 text-left"
                          >
                            <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide" style={{ color: palette.muted }}>
                              {ann.type === 'highlight' ? (
                                <span
                                  className="inline-block h-2.5 w-2.5 rounded-full"
                                  style={{
                                    backgroundColor:
                                      HIGHLIGHT_COLORS[ann.color || 'yellow'].hex,
                                  }}
                                />
                              ) : (
                                <Bookmark className="h-3 w-3" style={{ color: palette.accent }} />
                              )}
                              <span>{ann.type}</span>
                              {ann.chapterTitle && <span>· {ann.chapterTitle}</span>}
                            </div>
                            <p className="line-clamp-4 leading-relaxed">{ann.excerpt}</p>
                          </button>
                          <button
                            onClick={() => {
                              if (user) void deleteAnnotation(user, book.id, ann.id)
                            }}
                            className="rounded p-1 opacity-60 hover:bg-red-500/10 hover:text-red-500 hover:opacity-100"
                            aria-label="Delete annotation"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {ann.type === 'highlight' && (
                          <input
                            type="text"
                            defaultValue={ann.note}
                            placeholder="Add note…"
                            onBlur={(e) => {
                              if (user && e.target.value !== ann.note) {
                                void updateAnnotationNote(user, book.id, ann.id, e.target.value)
                              }
                            }}
                            className="mt-2 w-full rounded-lg border bg-transparent px-2 py-1 text-[11px] outline-none"
                            style={{ borderColor: palette.border }}
                          />
                        )}
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* Bottom Progress Scrubber */}
      <footer
        className={`safe-bottom fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur-md transition-[transform,visibility] duration-200 motion-reduce:transition-none ${
          chromeVisible ? 'translate-y-0' : 'invisible translate-y-full'
        }`}
        style={{ backgroundColor: palette.chromeBg, borderColor: palette.border }}
      >
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-3 px-3 sm:px-5">
          <button
            onClick={() => turnWithFlip('prev')}
            className="rounded-lg p-1.5 hover:bg-black/5"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <div className="flex min-w-0 flex-1 flex-col items-center">
            <span className="max-w-full truncate text-xs font-medium tabular-nums" style={{ color: palette.muted }}>
              {pageLabel}
            </span>
            <input
              type="range"
              min={0}
              max={1000}
              value={Math.round(fraction * 1000)}
              onChange={(e) => {
                const f = Number(e.target.value) / 1000
                setFraction(f)
                if (book.format === 'epub') epubRef.current?.goToFraction(f)
                else pdfRef.current?.goToFraction(f)
              }}
              className="h-6 w-full accent-amber-600"
              aria-label="Reading progress"
            />
          </div>

          <span className="min-w-[44px] text-right text-xs font-semibold tabular-nums">
            {Math.round(fraction * 100)}%
          </span>

          <button
            onClick={() => turnWithFlip('next')}
            className="rounded-lg p-1.5 hover:bg-black/5"
            aria-label="Next page"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </footer>
    </div>
  )
}
