import { useEffect, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { catalogId, groupEditions, type CatalogEdition } from '../lib/storeEditions'
import { useDeviceBooks } from '../lib/useDeviceBooks'
import { ArrowRight, BookOpen, ChevronDown, Cloud, Download, ExternalLink, HardDrive, Loader2, RefreshCw, Search } from 'lucide-react'
import {
  discoverFormats, downloadEdition, editionKey, featured, fetchStoreCover, isStandardBook, knownFormats, searchStore, storeCoverUrl, type StoreBook,
} from '../lib/bookStore'
import { searchOpenLibrary, type OpenLibraryAccess, type OpenLibraryResult } from '../lib/openLibrary'
import { searchStandardEbooks, standardEbookUrl, standardFeatured } from '../lib/standardEbooks'
import type { StoreSourceFilter } from '../lib/storeSources'
import { IndianReleases } from './IndianReleases'
import { SaveCatalogLink } from './SaveCatalogLink'
import { StoreSources } from './StoreSources'
import { indianAuthors, matchesRelease, recentPicks } from '../lib/indianBooks'
import { getPreferredStorageProvider, localDb, setPreferredStorageProvider } from '../lib/db'
import { GDRIVE_SCOPE, hasGoogleDriveToken } from '../lib/googleDrive'
import { formatAuthError, supabase } from '../lib/supabase'
import { uploadBook } from '../lib/repository'
import { useAppStore } from '../store/useAppStore'
import type { AppUser, BookFormat, BookRecord, StorageProvider } from '../types'

const allCatalog: StoreBook[] = [
  ...standardFeatured.slice(0, 4),
  ...featured,
  ...standardFeatured.slice(4),
]
const genres = [...new Set(['All', 'Indian authors', ...allCatalog.map((book) => book.genre!)])]
const sourceTabs: { id: StoreSourceFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'gutenberg', label: 'Gutenberg' },
  { id: 'standard', label: 'Standard Ebooks' },
  { id: 'openlibrary', label: 'Open Library' },
  { id: 'publisher', label: 'Open editions' },
]
const colors = ['#763e43', '#24514b', '#364766', '#96522b', '#563c58', '#45606c']
const initialFeaturedCount = 12

const olAccessLabel: Record<OpenLibraryAccess, string> = {
  public: 'Read on Open Library',
  borrowable: 'Borrow on Open Library',
  preview: 'Check access on Open Library',
  catalog: 'View on Open Library',
}

function hashString(value: string) {
  let hash = 0
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) >>> 0
  return hash
}

function shortEditionTag(book: StoreBook) {
  if (isStandardBook(book)) return 'Proofread · CC0'
  if ('assets' in book) return book.license
  return 'Public domain (US)'
}

function Cover({ book }: { book: StoreBook }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const coverUrl = storeCoverUrl(book)
  if (coverUrl && failedUrl !== coverUrl) {
    return (
      <img
        src={coverUrl}
        alt=""
        loading="lazy"
        onError={() => setFailedUrl(coverUrl)}
        className="h-32 w-[84px] shrink-0 rounded-r-lg rounded-l-sm bg-paper-200 object-cover shadow-sm sm:h-36 sm:w-24"
      />
    )
  }
  const num = Number(book.id) || hashString(book.id)
  const label = 'assets' in book ? book.genre : isStandardBook(book) ? 'Standard' : 'Nº ' + book.id
  return (
    <div aria-hidden className="relative flex h-32 w-[84px] shrink-0 flex-col justify-between overflow-hidden rounded-r-lg rounded-l-sm p-2 text-center text-amber-100 shadow-sm sm:h-36 sm:w-24 sm:p-2.5"
      style={{ backgroundColor: colors[num % colors.length] }}>
      <span className="absolute inset-y-0 left-1 w-px bg-black/20 shadow-[1px_0_1px_#ffffff44]" />
      <span className="border-y border-current py-0.5 font-serif text-[8px] uppercase tracking-[.22em] sm:py-1 sm:text-[9px]">Chapter</span>
      <svg viewBox="0 0 80 76" fill="none" stroke="currentColor" strokeWidth=".7">
        <circle cx={num % 2 ? 28 : 52} cy="23" r="12" fill="currentColor" />
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} d={`M0 ${36 + i * 2} Q20 ${16 + num % 18 + i * 3} 40 ${40 + i * 2} T80 ${30 + i * 2}`} />
        ))}
      </svg>
      <span className="truncate font-serif text-[9px] tracking-wider sm:text-[10px] sm:tracking-widest">{label}</span>
    </div>
  )
}

function OpenLibraryCover({ item }: { item: OpenLibraryResult & { site?: string } }) {
  const [failed, setFailed] = useState(false)
  const num = hashString(item.key)
  if (item.coverUrl && !failed) {
    return (
      <img
        src={item.coverUrl}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-32 w-[84px] shrink-0 rounded-r-lg rounded-l-sm bg-paper-200 object-cover shadow-sm sm:h-36 sm:w-24"
      />
    )
  }
  return (
    <div aria-hidden className="relative flex h-32 w-[84px] shrink-0 flex-col justify-between overflow-hidden rounded-r-lg rounded-l-sm p-2 text-center text-amber-100 shadow-sm sm:h-36 sm:w-24 sm:p-2.5"
      style={{ backgroundColor: colors[num % colors.length] }}>
      <span className="absolute inset-y-0 left-1 w-px bg-black/20 shadow-[1px_0_1px_#ffffff44]" />
      <span className="border-y border-current py-0.5 font-serif text-[8px] uppercase tracking-[.22em] sm:py-1 sm:text-[9px]">Chapter</span>
      <svg viewBox="0 0 80 76" fill="none" stroke="currentColor" strokeWidth=".7">
        <circle cx={num % 2 ? 28 : 52} cy="23" r="12" fill="currentColor" />
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} d={`M0 ${36 + i * 2} Q20 ${16 + num % 18 + i * 3} 40 ${40 + i * 2} T80 ${30 + i * 2}`} />
        ))}
      </svg>
      <span className="font-serif text-[9px] tracking-wider sm:text-[10px] sm:tracking-widest">{item.year ?? (item.site ? 'Book link' : 'Open Lib')}</span>
    </div>
  )
}

function requestError(err: unknown) {
  if (err instanceof TypeError || (err instanceof DOMException && err.name === 'TimeoutError')) {
    return 'Could not reach the catalog. Check your connection and try again.'
  }
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.'
}

function matchesSource(book: StoreBook, source: StoreSourceFilter) {
  if (source === 'all') return true
  if (source === 'standard') return isStandardBook(book)
  if (source === 'publisher') return 'assets' in book
  if (source === 'gutenberg') return !isStandardBook(book) && !('assets' in book)
  return false
}

function sourceInfo(book: StoreBook) {
  if (isStandardBook(book)) {
    return { name: 'Standard Ebooks', url: standardEbookUrl(book.repo) }
  }
  if ('assets' in book) {
    return { name: book.publisher, url: 'https://github.com/' + book.repo }
  }
  return { name: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/' + book.id }
}

interface StoreProps {
  user: AppUser
  onDownloadBook: (book: BookRecord) => Promise<void>
  onOpenBook: (book: BookRecord) => void
}

export function StoreView({ user, onOpenBook, onDownloadBook }: StoreProps) {
  const online = useAppStore((s) => s.isOnline)
  const library = useAppStore((s) => s.books)
  const settingsOpen = useAppStore((s) => s.settingsModalOpen)
  const setSettingsModalOpen = useAppStore((s) => s.setSettingsModalOpen)
  const addToast = useAppStore((s) => s.addToast)
  const deviceBooks = useDeviceBooks()
  const [readingList, setReadingList] = useState<CatalogEdition[]>([])
  const [listOpen, setListOpen] = useState(false)
  const [inAppOnly, setInAppOnly] = useState(false)
  const [selected, setSelected] = useState<Record<string, string>>({})
  const listPrefix = 'reading-list:' + user.uid + ':'
  useEffect(() => {
    const subscription = liveQuery(() => localDb.meta.where('key').startsWith(listPrefix).toArray()).subscribe({
      next: rows => setReadingList(rows.map(row => row.value as CatalogEdition)),
      error: () => setError('Could not load your reading list on this device.'),
    })
    return () => subscription.unsubscribe()
  }, [listPrefix])

  function saveAction(edition: CatalogEdition) {
    const id = catalogId(edition)
    const included = readingList.some(item => catalogId(item) === id)
    async function toggle() {
      try {
        if (included) await localDb.meta.delete(listPrefix + id)
        else await localDb.meta.put({ key: listPrefix + id, value: edition })
      } catch {
        setError('Could not update your reading list. Check your device storage and try again.')
      }
    }
    return <button type="button" aria-pressed={included} onClick={() => void toggle()}
      className="mt-2 text-left text-xs font-medium text-amber-800 hover:underline">
      {included ? 'Remove from reading list' : 'Save for later'}
    </button>
  }

  const [query, setQuery] = useState('')
  const [source, setSource] = useState<StoreSourceFilter>('all')
  const [genre, setGenre] = useState('All')
  const [format, setFormat] = useState<BookFormat | 'all'>('all')
  const [showAllBooks, setShowAllBooks] = useState(false)
  const [discovered, setDiscovered] = useState<Record<string, BookFormat[] | null>>({})
  const [results, setResults] = useState<{ term: string; page: number; books: StoreBook[]; hasNext: boolean }>()
  const [olResults, setOlResults] = useState<{ term: string; page: number; books: OpenLibraryResult[]; hasNext: boolean }>()
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<Map<string, string>>(new Map())
  const [storagePref, setStoragePref] = useState<StorageProvider>(() => getPreferredStorageProvider())
  const [driveConnected, setDriveConnected] = useState(() => hasGoogleDriveToken())
  const request = useRef<AbortController>()
  const prefix = 'store:' + user.uid + ':'

  const effectiveStorage: StorageProvider =
    user.provider === 'google' && storagePref === 'gdrive' ? 'gdrive' : 'supabase'
  const driveDisconnected = !user.isGuest && effectiveStorage === 'gdrive' && !driveConnected

  const isOpenLibrary = source === 'openlibrary'
  const india = !isOpenLibrary && genre === 'Indian authors' && !results
  const activeTerm = isOpenLibrary ? olResults?.term : results?.term
  const indianSearch = activeTerm && (isOpenLibrary ? olResults?.page : results?.page) === 1 && (
    recentPicks.some((book) => matchesRelease(book, activeTerm)) ||
    indianAuthors.some((author) => author.toLowerCase().includes(activeTerm.toLowerCase()))
  )
  const showReleases = !inAppOnly && !listOpen && ((isOpenLibrary && (!olResults || indianSearch)) || (!isOpenLibrary && format === 'all' && (india || indianSearch)))

  function formatsFor(book: StoreBook) {
    const formats = knownFormats(book) ?? discovered[book.id]
    if (formats?.length) return formats
    const imported = (['epub', 'pdf'] as const).filter(kind =>
      library.some(item => item.id === saved.get(editionKey(book, kind)) && item.inMyLibrary))
    return imported.length ? imported : formats
  }

  const baseSelection = isOpenLibrary ? [] : (results?.books ?? allCatalog.filter((book) =>
    matchesSource(book, source) &&
    (genre === 'All' || (book.genre === genre && (!india || matchesRelease({ ...book, category: 'Nonfiction' }, query))))
  ))

  const candidates: CatalogEdition[] = listOpen ? readingList : [
    ...baseSelection,
    ...(isOpenLibrary || source === 'all' && results ? olResults?.books ?? [] : []),
  ]
  const deduped = groupEditions(candidates.filter(edition => {
    if ('key' in edition) return !inAppOnly && (format === 'all' || isOpenLibrary)
    const formats = formatsFor(edition)
    return (!inAppOnly || !!formats?.length) && (format === 'all' || formats?.includes(format))
  }))
  const canCollapse = !listOpen && !isOpenLibrary && !results && !showReleases && genre === 'All' && deduped.length > initialFeaturedCount
  const books = canCollapse && !showAllBooks ? deduped.slice(0, initialFeaturedCount) : deduped
  const checking = online && candidates.some(book => !('key' in book) && formatsFor(book) === undefined)
  const hasActiveFilters = inAppOnly || genre !== 'All' || format !== 'all'

  useEffect(() => {
    if (!online || (!results && !listOpen)) return
    const controller = new AbortController()
    const pending = (listOpen ? readingList.filter((item): item is StoreBook => !('key' in item)) : results!.books).filter((book) => !knownFormats(book))
    // Limit concurrent rights/format lookups. Never download books just to display a page.
    async function worker() {
      while (!controller.signal.aborted) {
        const book = pending.shift()
        if (!book) return
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
        const formats = await discoverFormats(book, signal).catch(() => null)
        if (!controller.signal.aborted) {
          setDiscovered((current) => ({ ...current, [book.id]: formats }))
        }
      }
    }
    for (let i = 0; i < 3; i++) void worker()
    return () => controller.abort()
  }, [results, listOpen, readingList, online])

  useEffect(() => {
    void localDb.meta.where('key').startsWith(prefix).toArray().then((rows) => {
      setSaved(new Map(rows.map(({ key, value }) => [key.slice(prefix.length), String(value)])))
    })
    return () => request.current?.abort()
  }, [prefix])

  useEffect(() => {
    setStoragePref(getPreferredStorageProvider())
    setDriveConnected(hasGoogleDriveToken())
  }, [settingsOpen, user.uid])

  function chooseStorage(next: StorageProvider) {
    setStoragePref(next)
    setPreferredStorageProvider(next)
    setError('')
    addToast({
      text:
        next === 'gdrive'
          ? hasGoogleDriveToken()
            ? 'Store downloads will save to your Google Drive.'
            : 'Google Drive selected. Reconnect Drive before downloading.'
          : 'Store downloads will save to Chapter Connect Cloud.',
      type: next === 'gdrive' && !hasGoogleDriveToken() ? 'warning' : 'info',
    })
  }

  async function reconnectDrive() {
    if (!supabase) return
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        scopes: GDRIVE_SCOPE,
        queryParams: { access_type: 'offline', prompt: 'consent' },
      },
    })
    if (oauthErr) addToast({ text: formatAuthError(oauthErr), type: 'error' })
  }

  function browse(category: string) {
    request.current?.abort()
    setSearching(false)
    setQuery('')
    setResults(undefined)
    setOlResults(undefined)
    setError('')
    setGenre(category)
    setShowAllBooks(false)
    if (category === 'Indian authors') setFormat('all')
    if (isOpenLibrary) setSource('all')
  }

  function resetFilters() {
    setInAppOnly(false)
    setGenre('All')
    setFormat('all')
    setShowAllBooks(false)
  }

  function selectSource(next: StoreSourceFilter) {
    setListOpen(false)
    if (next === 'openlibrary') { setFormat('all'); setInAppOnly(false) }
    request.current?.abort()
    setSearching(false)
    setError('')
    setSource(next)
    setResults(undefined)
    setOlResults(undefined)
    setGenre('All')
    setShowAllBooks(false)
    if (next === 'standard') setFormat((prev) => (prev === 'pdf' ? 'epub' : prev))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function search(term: string, page = 1, targetSource: StoreSourceFilter = source) {
    if (targetSource !== 'openlibrary' && genre === 'Indian authors' && !results) return
    if (!term) {
      if (targetSource === 'openlibrary') return setOlResults(undefined)
      return browse('All')
    }
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    setError('')
    setSearching(true)
    try {
      if (targetSource === 'openlibrary') {
        const data = await searchOpenLibrary(term, page, signal)
        if (!controller.signal.aborted) {
          setOlResults({ ...data, term, page })
          window.scrollTo(0, 0)
        }
        return
      }
      if (targetSource === 'standard') {
        const data = await searchStandardEbooks(term, page, signal)
        if (!controller.signal.aborted) {
          setDiscovered({})
          setResults({ ...data, term, page })
          window.scrollTo(0, 0)
        }
        return
      }
      if (targetSource === 'publisher') {
        const words = term.toLowerCase().split(/\s+/).filter(Boolean)
        const matches = allCatalog.filter((book) => {
          if (!('assets' in book)) return false
          const haystack = [book.title, book.author, book.publisher, book.genre].join(' ').toLowerCase()
          return words.every((word) => haystack.includes(word))
        })
        if (!controller.signal.aborted) {
          setDiscovered({})
          setResults({ books: matches, hasNext: false, term, page: 1 })
          window.scrollTo(0, 0)
        }
        return
      }
      if (targetSource === 'gutenberg') {
        const data = await searchStore(term, page, signal)
        if (!controller.signal.aborted) {
          setDiscovered({})
          setResults({
            ...data,
            books: data.books.filter((book) => matchesSource(book, 'gutenberg')),
            term,
            page,
          })
          setError(data.warning ?? '')
          window.scrollTo(0, 0)
        }
        return
      }

      // Keep results from available catalogs when another source fails.
      const [mainRes, seRes, olRes] = await Promise.allSettled([
        searchStore(term, page, signal),
        searchStandardEbooks(term, page, signal),
        searchOpenLibrary(term, page, signal),
      ])
      if (controller.signal.aborted) return
      const mainBooks = mainRes.status === 'fulfilled' ? mainRes.value.books : []
      const seBooks = seRes.status === 'fulfilled' ? seRes.value.books : []
      const combined = [...seBooks.slice(0, 4), ...mainBooks, ...seBooks.slice(4)]
      const hasNext =
        (mainRes.status === 'fulfilled' && mainRes.value.hasNext) ||
        (seRes.status === 'fulfilled' && seRes.value.hasNext) ||
        (olRes.status === 'fulfilled' && olRes.value.hasNext)

      if (!combined.length && mainRes.status === 'rejected' && seRes.status === 'rejected' && olRes.status === 'rejected') {
        throw mainRes.reason
      }
      let warning = mainRes.status === 'fulfilled' ? (mainRes.value.warning ?? '') : ''
      const unavailable = [
        mainRes.status === 'rejected' && 'Project Gutenberg',
        seRes.status === 'rejected' && 'Standard Ebooks',
        olRes.status === 'rejected' && 'Open Library',
      ].filter(Boolean)
      if (unavailable.length) warning = [warning, 'Search unavailable for ' + unavailable.join(', ') + '.'].filter(Boolean).join(' ')
      setOlResults(olRes.status === 'fulfilled' ? { ...olRes.value, term, page } : undefined)
      setDiscovered({})
      setResults({ books: combined, hasNext, term, page })
      setError(warning)
      window.scrollTo(0, 0)
    } catch (err) {
      if (!controller.signal.aborted) setError(requestError(err))
    } finally {
      if (!controller.signal.aborted) setSearching(false)
    }
  }

  async function read(edition: StoreBook, kind: BookFormat, existing?: BookRecord) {
    if (existing) return onOpenBook(existing)
    if (!user.isGuest && effectiveStorage === 'gdrive' && !hasGoogleDriveToken()) {
      setDriveConnected(false)
      setError('Google Drive is not connected right now. Reconnect Drive above or switch to Chapter Connect Cloud.')
      return
    }
    const controller = new AbortController()
    request.current = controller
    const key = editionKey(edition, kind)
    setBusy(key)
    setError('')
    try {
      const coverSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
      const [file, coverBlob] = await Promise.all([
        downloadEdition(edition, AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]), kind),
        fetchStoreCover(edition, coverSignal),
      ])
      if (controller.signal.aborted) return
      const { book, duplicate } = await uploadBook(file, user, useAppStore.getState().books, {
        visibility: 'private',
        coverBlob,
        storageProvider: user.isGuest ? undefined : effectiveStorage,
        catalogMetadata: kind === 'pdf' ? {
          title: edition.title + ('assets' in edition && edition.pdfSample ? ' · Sample' : ''),
          author: edition.author,
        } : undefined,
      })
      await localDb.meta.put({ key: prefix + key, value: book.id })
      if (!controller.signal.aborted) {
        const state = useAppStore.getState()
        if (state.books.some((item) => item.id === book.id)) {
          state.setBooks(state.books.map((item) => (item.id === book.id ? book : item)))
        } else {
          state.setBooks([book, ...state.books])
        }
        const destination = user.isGuest
          ? 'this browser'
          : (book.storageProvider ?? effectiveStorage) === 'gdrive'
            ? 'Google Drive'
            : 'Chapter Connect Cloud'
        addToast({
          text: duplicate
            ? `${edition.title} is already saved in ${destination}.`
            : `Saved to ${destination}.`,
          type: 'success',
        })
        onOpenBook(book)
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(edition.title + ' — ' + requestError(err))
      }
    } finally {
      if (!controller.signal.aborted) setBusy('')
    }
  }

  const activePagination = listOpen ? undefined : isOpenLibrary ? olResults : results
  const headingText = listOpen ? 'Reading list' : isOpenLibrary ? (olResults ? `Open Library results for “${olResults.term}”` : 'Open Library') : showReleases
    ? 'Read in Chapter Connect'
    : results
      ? `Results for “${results.term}”`
      : genre === 'All'
        ? (source === 'all' ? 'Featured books' : sourceTabs.find((t) => t.id === source)?.label)
        : genre

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      {/* Compact Store Header */}
      <section className="rounded-2xl bg-paper-900 px-5 py-4 text-paper-50 sm:rounded-3xl sm:px-7 sm:py-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="shrink-0">
            <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-amber-300">
              Free ebooks · EPUB &amp; PDF
            </p>
            <h1 className="mt-0.5 font-serif text-2xl leading-tight sm:text-3xl">Book Store</h1>
          </div>

          {!listOpen && <form
            className="flex w-full items-center gap-2 rounded-xl bg-white p-1.5 pl-3 text-paper-900 focus-within:ring-2 focus-within:ring-amber-300 sm:max-w-md lg:max-w-lg"
            onSubmit={(event) => { event.preventDefault(); if (!busy && online) void search(query.trim()) }}
          >
            <Search className="h-4 w-4 shrink-0 text-paper-700/70" />
            <input
              type="search"
              aria-label="Search by title or author"
              placeholder={
                india ? 'Filter titles, authors or fiction'
                  : isOpenLibrary ? 'Search 3M+ books on Open Library'
                    : 'Search by title or author'
              }
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              value={query}
              maxLength={120}
              onChange={(event) => setQuery(event.target.value)}
            />
            {india ? (
              <button type="button" onClick={() => setQuery('')} className="rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-semibold">
                Clear
              </button>
            ) : (
              <button disabled={!online || !!busy || searching} className="rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-60">
                {searching ? 'Searching…' : 'Search'}
              </button>
            )}
          </form>}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] leading-relaxed text-paper-200/90">
          <p>
            {user.isGuest ? 'Saved in this browser.' : 'New imports are saved privately.'}
            {' '}Verify local copyright rules for US public-domain editions.
          </p>

          {!user.isGuest && (
            user.provider === 'google' ? (
              <div className="inline-flex items-center gap-1 rounded-lg bg-white/10 p-0.5 text-[11px]" role="group" aria-label="Save destination">
                <span className="px-1.5 text-[10px] font-medium text-paper-200/80">Save to</span>
                <button
                  type="button"
                  disabled={!!busy}
                  aria-pressed={effectiveStorage === 'supabase'}
                  onClick={() => chooseStorage('supabase')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition ${
                    effectiveStorage === 'supabase'
                      ? 'bg-amber-300 text-paper-900'
                      : 'text-paper-100 hover:bg-white/10'
                  }`}
                >
                  <Cloud className="h-3 w-3" />
                  Chapter Connect Cloud
                </button>
                <button
                  type="button"
                  disabled={!!busy}
                  aria-pressed={effectiveStorage === 'gdrive'}
                  onClick={() => chooseStorage('gdrive')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition ${
                    effectiveStorage === 'gdrive'
                      ? 'bg-amber-300 text-paper-900'
                      : 'text-paper-100 hover:bg-white/10'
                  }`}
                >
                  <HardDrive className="h-3 w-3" />
                  Google Drive
                  {!driveConnected && (
                    <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" title="Not connected" />
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-medium text-paper-100 transition hover:bg-white/20"
              >
                <Cloud className="h-3 w-3 text-amber-300" />
                Save to Chapter Connect Cloud
              </button>
            )
          )}
        </div>
      </section>

      {driveDisconnected && (
        <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
          <p className="font-medium">
            Google Drive isn’t connected right now. Reconnect to save new downloads to Drive, or switch to Chapter Connect Cloud.
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={!online || !!busy}
              onClick={() => void reconnectDrive()}
              className="inline-flex items-center gap-1 rounded-lg bg-paper-900 px-2.5 py-1.5 font-semibold text-paper-50 hover:bg-paper-800 disabled:opacity-60"
            >
              <RefreshCw className="h-3 w-3" />
              Reconnect Drive
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => chooseStorage('supabase')}
              className="rounded-lg border border-amber-400 bg-white px-2.5 py-1.5 font-semibold text-amber-950 hover:bg-amber-100"
            >
              Use Chapter Connect Cloud
            </button>
          </div>
        </div>
      )}

      {/* Primary Source Tabs — single scrollable underline bar */}
      <div className="relative mt-4 flex items-center justify-between gap-4 border-b border-paper-200">
        <div
          className="no-scrollbar flex flex-1 items-center gap-5 overflow-x-auto pr-8 sm:pr-0"
          role="group"
          aria-label="Store sections"
        >
          <button disabled={!!busy} aria-pressed={listOpen}
            onClick={() => { selectSource('all'); setFormat('all'); setInAppOnly(false); setListOpen(true) }}
            className="shrink-0 pb-2.5 text-xs font-semibold aria-pressed:underline sm:text-sm">
            Reading list ({readingList.length})
          </button>
          {sourceTabs.map((tab) => {
            const active = !listOpen && source === tab.id
            return (
              <button
                key={tab.id}
                disabled={!!busy}
                aria-pressed={active}
                onClick={() => selectSource(tab.id)}
                className={`relative shrink-0 whitespace-nowrap pb-2.5 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? 'text-paper-900'
                    : 'text-paper-700/80 hover:text-paper-900'
                }`}
              >
                {tab.label}
                {active && (
                  <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-paper-900" />
                )}
              </button>
            )
          })}
        </div>
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-paper-50 via-paper-50/80 to-transparent sm:hidden"
        />
        <a
          href="#store-sources"
          className="hidden shrink-0 whitespace-nowrap pb-2.5 text-xs font-medium text-amber-800 hover:underline sm:inline-block"
        >
          All sources ↓
        </a>
      </div>

      {/* Unified Secondary Filter Bar */}
      <label className="my-3 inline-flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={inAppOnly} disabled={!!busy} onChange={event => {
          if (isOpenLibrary && event.target.checked) {
            selectSource('all')
            if (query.trim()) void search(query.trim(), 1, 'all')
          }
          setInAppOnly(event.target.checked)
        }} /> Read in app
      </label>
      {!listOpen && (!isOpenLibrary ? (
        <div className="my-3.5 sm:my-4">
          {/* Mobile: compact 2-select row (saves 5 lines of pills) */}
          <div className="flex items-center gap-2 sm:hidden">
            <label className="relative flex-1">
              <span className="sr-only">Genre</span>
              <select
                aria-label="Filter by genre"
                disabled={!!busy}
                value={genre}
                onChange={(event) => browse(event.target.value)}
                className="w-full appearance-none rounded-xl border border-paper-200 bg-white py-2 pl-3 pr-8 text-xs font-medium text-paper-900 outline-none focus:border-paper-700"
              >
                {genres.map((name) => (
                  <option key={name} value={name}>{name === 'All' ? 'All genres' : name}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-paper-700" />
            </label>

            <label className="relative w-36 shrink-0">
              <span className="sr-only">Format</span>
              <select
                aria-label="Filter by format"
                disabled={!!busy}
                value={format}
                onChange={(event) => setFormat(event.target.value as BookFormat | 'all')}
                className="w-full appearance-none rounded-xl border border-paper-200 bg-white py-2 pl-3 pr-8 text-xs font-medium text-paper-900 outline-none focus:border-paper-700"
              >
                <option value="all">All formats</option>
                <option value="epub">EPUB</option>
                <option value="pdf">PDF</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-paper-700" />
            </label>
          </div>

          {/* Desktop: single scrollable genre row + pinned format toggle */}
          <div className="hidden items-center justify-between gap-4 sm:flex">
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
              {genres.map((name) => (
                <button
                  key={name}
                  disabled={!!busy}
                  aria-pressed={!results && genre === name}
                  onClick={() => browse(name)}
                  className="shrink-0 whitespace-nowrap rounded-full border border-paper-200 bg-white px-3 py-1 text-xs font-medium text-paper-700 transition hover:border-paper-400 aria-pressed:border-paper-900 aria-pressed:bg-paper-900 aria-pressed:text-white"
                >
                  {name}
                </button>
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-medium text-paper-700 hover:text-paper-900 hover:underline"
                >
                  Reset
                </button>
              )}
              <div className="flex gap-0.5 rounded-lg border border-paper-200 bg-paper-100/80 p-0.5" role="group" aria-label="Book format">
                {(['all', 'epub', 'pdf'] as const).map((kind) => (
                  <button
                    key={kind}
                    disabled={!!busy}
                    aria-pressed={kind === format}
                    onClick={() => setFormat(kind)}
                    className="rounded-md px-2.5 py-1 text-xs font-semibold text-paper-700 transition hover:text-paper-900 aria-pressed:bg-white aria-pressed:text-paper-900 aria-pressed:shadow-sm"
                  >
                    {kind === 'all' ? 'All' : kind.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="my-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paper-200 bg-paper-100/70 px-4 py-2.5 text-xs text-paper-700">
          <p>
            Listings open on <span className="font-semibold text-paper-900">openlibrary.org</span> for online reading, previews, or borrowing.
          </p>
          {!olResults && online && (
            <button
              type="button"
              disabled={searching}
              onClick={() => { setQuery('classic fiction'); void search('classic fiction', 1, 'openlibrary') }}
              className="shrink-0 rounded-lg bg-white px-3 py-1.5 font-semibold text-paper-900 shadow-sm hover:bg-amber-100"
            >
              Explore classics
            </button>
          )}
        </div>
      ))}

      {!online && <p role="status" className="mb-3 text-xs text-paper-700">Offline. Connect to search and download new books.</p>}
      {error && (
        <div role="alert" className="sticky top-28 z-10 mb-4 flex items-center justify-between gap-2 rounded-xl bg-amber-100 p-3 text-sm text-amber-950 sm:top-16">
          {error}<button className="shrink-0 font-semibold" onClick={() => setError('')}>Dismiss</button>
        </div>
      )}
      {showReleases && <IndianReleases term={india ? query : activeTerm ?? ''} online={online} saveAction={saveAction} />}

      {(listOpen || !isOpenLibrary || olResults) && <>
          {(!showReleases || !!books.length) && (
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 aria-live="polite" className="break-words font-serif text-lg font-semibold sm:text-xl">
                {headingText}
              </h2>
              <span className="text-xs text-paper-700">
                {activePagination ? `Page ${activePagination.page}` : `${deduped.length} ${deduped.length === 1 ? 'book' : 'books'}`}
                {checking && ' · Checking…'}
              </span>
            </div>
          )}
          {listOpen && <div>
            <p className="text-xs text-paper-700">Saved on this device. Add a title from another catalog using its book link.</p>
            <SaveCatalogLink onSave={async item => { await localDb.meta.put({ key: listPrefix + catalogId(item), value: item }) }} />
          </div>}
          {!showReleases && !books.length && !checking && (
            <p className="py-12 text-center text-sm text-paper-700">
              {listOpen && !readingList.length ? 'Your reading list is empty. Choose Save for later on a Store title.' : source === 'standard' && format === 'pdf'
                ? 'Standard Ebooks offers proofread EPUB editions. Switch to All formats or EPUB.'
                : format === 'all'
                  ? 'No matches. Try a different title or author.'
                  : 'No matching editions on this page. Try all formats or another selection.'}
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {books.map(({ key: workKey, editions }) => {
              const book = editions.find(item => catalogId(item) === selected[workKey]) ?? editions[0]
              const picker = editions.length > 1 && <label className="mt-2 grid max-w-full gap-1 text-xs">
                Edition
                <select aria-label={'Edition of ' + book.title} value={catalogId(book)} disabled={!!busy}
                  onChange={event => setSelected({ ...selected, [workKey]: event.target.value })}
                  className="max-w-full rounded border border-paper-200 p-1">
                  {editions.map(item => <option key={catalogId(item)} value={catalogId(item)}>
                    {'key' in item ? item.site ?? 'Open Library' : sourceInfo(item).name + ' · ' + (formatsFor(item)?.join(' / ').toUpperCase() ?? 'Check formats')}
                  </option>)}
                </select>
              </label>
              if ('key' in book) return <article key={workKey} className="flex gap-3.5 rounded-2xl border border-paper-200 bg-white p-4">
                <OpenLibraryCover key={book.key} item={book} />
                <div className="flex min-w-0 flex-col items-start">
                  <span className="text-xs text-paper-700">{book.site ?? 'Open Library'}</span>
                  <h3 className="font-serif font-semibold">{book.title}</h3>
                  <p className="text-xs text-paper-700">{book.author}{book.year && ' · ' + book.year}</p>
                  {picker}
                  <a href={book.url} target="_blank" rel="noreferrer" className="mt-2 text-xs font-semibold hover:underline">
                    {book.site ? 'Visit ' + book.site : olAccessLabel[book.access]} ↗
                  </a>
                  {saveAction(book)}
                </div>
              </article>
              const formats = formatsFor(book)
              const { name: sourceName, url } = sourceInfo(book)
              return (
                <article key={workKey} className="flex gap-3.5 rounded-2xl border border-paper-200 bg-white p-3.5 transition hover:border-paper-300 sm:gap-4 sm:p-4">
                  <Cover book={book} />
                  <div className="flex min-w-0 flex-1 flex-col items-start">
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={'View ' + book.title + ' on ' + sourceName}
                      className="inline-flex max-w-full items-center gap-1 truncate text-[10px] font-medium text-amber-800 hover:underline"
                    >
                      <span className="truncate">{sourceName}</span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-75" />
                    </a>
                    <h3 className="mt-1 line-clamp-2 break-words font-serif text-[15px] font-semibold leading-snug text-paper-900" title={book.title}>
                      {book.title}
                    </h3>
                    <p className="mt-0.5 line-clamp-1 break-words text-xs text-paper-700" title={book.author}>
                      {book.author}
                    </p>
                    <p className="mt-1.5 text-[10px] text-paper-700/75">
                      {shortEditionTag(book)}
                    </p>
                    {picker}
                    <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                      {formats === undefined ? (
                        <span className="text-xs text-paper-700">{online ? 'Checking formats…' : 'Connect to check formats'}</span>
                      ) : !formats?.length ? (
                        <span className="text-xs text-paper-700">No verified download</span>
                      ) : formats.filter((kind) => format === 'all' || kind === format).map((kind) => {
                        const key = editionKey(book, kind)
                        const existing = library.find((item) => item.id === saved.get(key) && item.inMyLibrary)
                        const loading = busy === key
                        const Icon = loading ? Loader2 : existing ? BookOpen : Download
                        const label = kind === 'pdf' && 'assets' in book && book.pdfSample
                          ? 'PDF sample' : kind.toUpperCase()
                        return (
                          <span key={kind} className="inline-flex flex-col items-start gap-1"><button
                            onClick={() => void read(book, kind, existing)}
                            aria-label={'Read ' + label + ' of ' + book.title}
                            disabled={!!busy || searching || (!online && !(existing && deviceBooks.has(existing.id)))}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                              existing
                                ? 'bg-paper-900 text-paper-50 hover:bg-paper-800'
                                : 'bg-paper-100 text-paper-900 hover:bg-amber-200'
                            }`}
                          >
                            <Icon className={'h-3.5 w-3.5 ' + (loading ? 'animate-spin' : '')} />
                            {loading ? 'Preparing…' : 'Read ' + label}
                          </button>
                          {existing && (deviceBooks.has(existing.id) ? <small>Available offline</small> :
                            existing.storagePath && <button type="button" disabled={!online || !!busy}
                              className="text-xs text-amber-800 hover:underline disabled:opacity-60"
                              onClick={async () => {
                                setBusy('download:' + key)
                                try { await onDownloadBook(existing) } finally { setBusy('') }
                              }}>Download to this device</button>)}
                          </span>
                        )
                      })}
                    </div>
                    {saveAction(book)}
                  </div>
                </article>
              )
            })}
          </div>

          {canCollapse && (
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllBooks((prev) => !prev)}
                className="rounded-xl border border-paper-200 bg-white px-4 py-2 text-xs font-semibold text-paper-800 transition hover:border-paper-400 hover:bg-paper-50"
              >
                {showAllBooks ? 'Show fewer books' : `Show all ${deduped.length} books`}
              </button>
            </div>
          )}
        </>}

      {activePagination && (activePagination.page > 1 || activePagination.hasNext) && (
        <div className="mt-5 flex justify-center gap-4 text-xs font-semibold">
          {[-1, 1].map((step) => (
            <button key={step} disabled={!!busy || searching || !online || (step < 0 ? activePagination.page === 1 : !activePagination.hasNext)}
              onClick={() => void search(activePagination.term, activePagination.page + step)}
              className="flex items-center gap-1 rounded-xl border border-paper-200 bg-white px-4 py-2 hover:border-paper-400 disabled:opacity-40">
              {step < 0 ? 'Previous' : 'Next'}<ArrowRight className={'h-3.5 w-3.5 ' + (step < 0 ? 'rotate-180' : '')} />
            </button>
          ))}
        </div>
      )}

      {!listOpen && !inAppOnly && <StoreSources
        activeSource={source}
        searchTerm={activeTerm ?? query}
        onSelectSource={selectSource}
      />}
    </main>
  )
}
