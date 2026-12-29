import { useMemo, useState } from 'react'
import {
  BookOpen,
  Cloud,
  Globe,
  Grid,
  List,
  Search,
  Upload,
  Sparkles,
  Clock,
} from 'lucide-react'
import { formatRelativeTime } from '../lib/crypto'
import { useAppStore } from '../store/useAppStore'
import type { BookRecord, BookStatus } from '../types'
import { useDeviceBooks } from '../lib/useDeviceBooks'
import { BookCard } from './BookCard'

interface LibraryViewProps {
  onOpenBook: (book: BookRecord) => void
  onDownloadBook: (book: BookRecord) => void
  onRemoveCache: (book: BookRecord) => void
  onToggleVisibility: (book: BookRecord) => void
  onDeleteBook: (book: BookRecord) => void
  onTriggerUpload: () => void
}

type SortKey = 'recent' | 'added' | 'title'
type ShelfScope = 'mine' | 'catalog'

export function LibraryView({
  onOpenBook,
  onDownloadBook,
  onRemoveCache,
  onToggleVisibility,
  onDeleteBook,
  onTriggerUpload,
}: LibraryViewProps) {
  const books = useAppStore((s) => s.books)
  const deviceBooks = useDeviceBooks()
  const booksLoading = useAppStore((s) => s.booksLoading)
  const user = useAppStore((s) => s.user)

  const [scope, setScope] = useState<ShelfScope>('mine')
  const [queryText, setQueryText] = useState('')
  const [filter, setFilter] = useState<'all' | BookStatus>('all')
  const [sortBy, setSortBy] = useState<SortKey>('recent')
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')

  const showGuestBanner = Boolean(user?.isGuest)
  const sharedCount = useMemo(
    () => books.filter((b) => b.visibility === 'shared').length,
    [books]
  )

  const continueReading = useMemo(() => {
    return [...books]
      .filter((b) => b.lastOpenedAt && b.status !== 'finished')
      .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
      .slice(0, 3)
  }, [books])

  const filteredBooks = useMemo(() => {
    const q = queryText.trim().toLowerCase()
    const list = books.filter((b) => {
      if (scope === 'mine' && !b.inMyLibrary) return false
      if (scope === 'catalog' && b.visibility !== 'shared') return false
      if (filter !== 'all' && b.status !== filter) return false
      if (!q) return true
      return b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q)
    })

    list.sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title)
      if (sortBy === 'added') return b.addedAt - a.addedAt
      return (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt)
    })
    return list
  }, [books, scope, filter, queryText, sortBy])

  const filters: Array<{ key: 'all' | BookStatus; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'reading', label: 'Reading' },
    { key: 'unread', label: 'Unread' },
    { key: 'finished', label: 'Finished' },
  ]

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
      {/* Guest preview banner */}
      {showGuestBanner && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-center gap-2.5">
            <Cloud className="h-4 w-4 flex-shrink-0 text-amber-700" />
            <span>
              <strong>Offline Preview:</strong> Sign in to sync your uploaded books, reading
              history, and highlights across all your devices.
            </span>
          </div>
          <button
            onClick={() => useAppStore.getState().setUser(null)}
            className="rounded-lg bg-amber-700 px-3 py-1.5 font-medium text-white transition hover:bg-amber-800"
          >
            Sign in
          </button>
        </div>
      )}

      {/* Continue Reading strip */}
      {continueReading.length > 0 && !queryText && filter === 'all' && scope === 'mine' && (
        <section className="mb-8">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-paper-900">Continue Reading</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {continueReading.map((book) => {
              const pct = Math.round(book.progress.fraction * 100)
              return (
                <button
                  key={book.id}
                  onClick={() => onOpenBook(book)}
                  className="group flex w-full min-w-0 items-center gap-3.5 overflow-hidden rounded-2xl border border-paper-200/80 bg-white p-3 text-left shadow-sm transition hover:border-amber-300 hover:shadow-md"
                >
                  <div className="h-20 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-paper-200">
                    {book.coverUrl ? (
                      <img
                        src={book.coverUrl}
                        alt={book.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-paper-900 text-amber-400">
                        <BookOpen className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-paper-900 group-hover:text-amber-800">
                      {book.title}
                    </h3>
                    <p className="truncate text-xs text-paper-700">{book.author}</p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-100">
                        <div
                          className="h-full rounded-full bg-amber-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-semibold tabular-nums text-amber-800">
                        {pct}%
                      </span>
                    </div>
                    {book.lastOpenedAt && (
                      <div className="mt-1 flex items-center gap-1 text-[10px] text-paper-700/75">
                        <Clock className="h-3 w-3" />
                        <span>{formatRelativeTime(book.lastOpenedAt)}</span>
                      </div>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Central Catalog Scope Switch (My Library vs Shared Catalog) */}
      {!showGuestBanner && (
        <div className="mb-4 flex items-center gap-2">
          <button
            onClick={() => setScope('mine')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              scope === 'mine'
                ? 'bg-paper-900 text-paper-50 shadow-sm'
                : 'border border-paper-200 bg-white text-paper-700 hover:bg-paper-100'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            My Library
          </button>
          <button
            onClick={() => setScope('catalog')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              scope === 'catalog'
                ? 'bg-paper-900 text-paper-50 shadow-sm'
                : 'border border-paper-200 bg-white text-paper-700 hover:bg-paper-100'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Shared Catalog
            {sharedCount > 0 && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-bold text-amber-700">
                {sharedCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Toolbar */}
      <section className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-700/60" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search title or author…"
            className="w-full rounded-xl border border-paper-200 bg-white py-2 pl-9 pr-3 text-sm text-paper-900 outline-none transition focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl bg-paper-100 p-1">
            {filters.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  filter === f.key
                    ? 'bg-white text-paper-900 shadow-sm'
                    : 'text-paper-700 hover:text-paper-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-xl border border-paper-200 bg-white px-2.5 py-1.5 text-xs font-medium text-paper-800 outline-none focus:border-amber-600"
            aria-label="Sort books"
          >
            <option value="recent">Last Read</option>
            <option value="added">Recently Added</option>
            <option value="title">Title (A–Z)</option>
          </select>

          <div className="flex items-center rounded-xl border border-paper-200 bg-white p-0.5">
            <button
              onClick={() => setLayout('grid')}
              className={`rounded-lg p-1.5 transition ${
                layout === 'grid' ? 'bg-paper-100 text-paper-900' : 'text-paper-700'
              }`}
              aria-label="Grid view"
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setLayout('list')}
              className={`rounded-lg p-1.5 transition ${
                layout === 'list' ? 'bg-paper-100 text-paper-900' : 'text-paper-700'
              }`}
              aria-label="List view"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Books Grid / List */}
      {booksLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="animate-pulse rounded-2xl border border-paper-200 bg-white p-2.5">
              <div className="aspect-[2/3] w-full rounded-xl bg-paper-200/70" />
              <div className="mt-3 h-3 w-3/4 rounded bg-paper-200/70" />
              <div className="mt-1.5 h-2.5 w-1/2 rounded bg-paper-200/50" />
            </div>
          ))}
        </div>
      ) : filteredBooks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-paper-300/80 bg-white/60 px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-paper-100 text-amber-700">
            {scope === 'catalog' ? (
              <Globe className="h-7 w-7" />
            ) : (
              <BookOpen className="h-7 w-7" />
            )}
          </div>
          <h3 className="mt-4 text-base font-semibold text-paper-900">
            {scope === 'catalog'
              ? 'No shared books yet'
              : books.length === 0
                ? 'Your library is empty'
                : 'No matching books'}
          </h3>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-paper-700">
            {scope === 'catalog'
              ? 'Upload an EPUB or PDF and keep it shared to build the central library catalog.'
              : books.length === 0
                ? 'Drag & drop an EPUB or PDF anywhere on this page, or tap Upload. Once uploaded, it syncs across all your signed-in devices.'
                : 'Try clearing your search or switching the status filter.'}
          </p>
          {books.length === 0 && (
            <button
              onClick={onTriggerUpload}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-paper-900 px-4 py-2.5 text-sm font-medium text-paper-50 shadow-sm transition hover:bg-paper-800"
            >
              <Upload className="h-4 w-4" />
              Upload your first book
            </button>
          )}
        </div>
      ) : layout === 'grid' ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredBooks.map((book) => (
            <BookCard
              key={book.id}
              book={{ ...book, cachedLocally: deviceBooks.has(book.id) }}
              currentUid={user?.uid || ''}
              layout="grid"
              onOpen={onOpenBook}
              onDownload={onDownloadBook}
              onRemoveCache={onRemoveCache}
              onToggleVisibility={onToggleVisibility}
              onDelete={onDeleteBook}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredBooks.map((book) => (
            <BookCard
              key={book.id}
              book={{ ...book, cachedLocally: deviceBooks.has(book.id) }}
              currentUid={user?.uid || ''}
              layout="list"
              onOpen={onOpenBook}
              onDownload={onDownloadBook}
              onRemoveCache={onRemoveCache}
              onToggleVisibility={onToggleVisibility}
              onDelete={onDeleteBook}
            />
          ))}
        </div>
      )}
    </main>
  )
}
