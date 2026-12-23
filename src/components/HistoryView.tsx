import {
  BookOpen,
  Clock,
  History,
  Monitor,
  Smartphone,
  Trash2,
  Play,
} from 'lucide-react'
import { formatDuration, formatRelativeTime } from '../lib/crypto'
import { useAppStore } from '../store/useAppStore'
import type { BookRecord, HistoryEntry } from '../types'

interface HistoryViewProps {
  onResumeBook: (book: BookRecord) => void
  onDeleteEntry: (entry: HistoryEntry) => void
  onClearAll: () => void
}

function isMobileLabel(label: string): boolean {
  return /iPhone|Android|iPad/i.test(label)
}

export function HistoryView({ onResumeBook, onDeleteEntry, onClearAll }: HistoryViewProps) {
  const history = useAppStore((s) => s.history)
  const books = useAppStore((s) => s.books)

  const handleOpen = (entry: HistoryEntry) => {
    const match = books.find((b) => b.id === entry.bookId)
    if (match) {
      onResumeBook(match)
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-paper-900">
            <History className="h-5 w-5 text-amber-600" />
            Reading History
          </h1>
          <p className="mt-0.5 text-xs text-paper-700">
            Every book you open is logged across your signed-in devices so you can jump back in.
          </p>
        </div>

        {history.length > 0 && (
          <button
            onClick={() => {
              if (window.confirm('Clear all reading history? Your books and highlights stay safe.')) {
                onClearAll()
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-paper-300 bg-white px-3 py-1.5 text-xs font-medium text-paper-800 transition hover:bg-red-50 hover:text-red-700 hover:border-red-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear History
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-paper-300/80 bg-white/60 px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-paper-100 text-amber-700">
            <Clock className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-paper-900">No reading history yet</h3>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-paper-700">
            Open any book from your Library to start tracking your cross-device reading sessions.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((entry) => {
            const existsInLibrary = books.some((b) => b.id === entry.bookId)
            const pct = Math.round(entry.fraction * 100)
            const MobileIcon = isMobileLabel(entry.deviceLabel) ? Smartphone : Monitor

            return (
              <div
                key={entry.id}
                className="group flex items-center gap-4 rounded-2xl border border-paper-200/80 bg-white p-3.5 transition hover:border-paper-300 hover:shadow-md"
              >
                <div className="h-20 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-paper-200 shadow-sm">
                  {entry.coverUrl ? (
                    <img
                      src={entry.coverUrl}
                      alt={entry.bookTitle}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-paper-900 text-amber-400">
                      <BookOpen className="h-5 w-5" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-paper-900">
                        {entry.bookTitle}
                      </h3>
                      <p className="truncate text-xs text-paper-700">{entry.bookAuthor}</p>
                    </div>
                    <span className="flex-shrink-0 text-[11px] font-medium text-paper-700/80">
                      {formatRelativeTime(entry.lastActiveAt)}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-paper-700">
                    <span className="inline-flex items-center gap-1 rounded-full bg-paper-100 px-2 py-0.5 font-medium">
                      <MobileIcon className="h-3 w-3 text-paper-700/80" />
                      {entry.deviceLabel}
                    </span>
                    {entry.chapterTitle && (
                      <span className="max-w-[220px] truncate text-paper-700/90">
                        {entry.chapterTitle}
                      </span>
                    )}
                    {entry.durationSeconds > 5 && (
                      <span className="text-paper-700/80">
                        {formatDuration(entry.durationSeconds)} session
                      </span>
                    )}
                    <span className="font-semibold tabular-nums text-amber-800">{pct}%</span>
                  </div>

                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-paper-100">
                    <div
                      className="h-full rounded-full bg-amber-600"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-shrink-0 items-center gap-1.5">
                  {existsInLibrary && (
                    <button
                      onClick={() => handleOpen(entry)}
                      className="inline-flex items-center gap-1 rounded-xl bg-paper-900 px-3 py-1.5 text-xs font-medium text-paper-50 transition hover:bg-paper-800"
                    >
                      <Play className="h-3 w-3" />
                      <span className="hidden sm:inline">Resume</span>
                    </button>
                  )}
                  <button
                    onClick={() => onDeleteEntry(entry)}
                    className="rounded-lg p-1.5 text-paper-700/70 transition hover:bg-red-50 hover:text-red-600"
                    aria-label="Remove history entry"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </main>
  )
}
