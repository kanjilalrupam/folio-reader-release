import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Download, ExternalLink, Loader2, Search } from 'lucide-react'
import {
  discoverFormats, downloadEdition, editionKey, featured, isStandardBook, knownFormats, searchStore, type StoreBook,
} from '../lib/bookStore'
import { searchOpenLibrary, type OpenLibraryAccess, type OpenLibraryResult } from '../lib/openLibrary'
import { searchStandardEbooks, standardEbookUrl, standardFeatured } from '../lib/standardEbooks'
import type { StoreSourceFilter } from '../lib/storeSources'
import { IndianReleases } from './IndianReleases'
import { StoreSources } from './StoreSources'
import { indianAuthors, matchesRelease, recentPicks } from '../lib/indianBooks'
import { localDb } from '../lib/db'
import { uploadBook } from '../lib/repository'
import { useAppStore } from '../store/useAppStore'
import type { AppUser, BookFormat, BookRecord } from '../types'

const allCatalog: StoreBook[] = [
  ...standardFeatured.slice(0, 4),
  ...featured,
  ...standardFeatured.slice(4),
]
const genres = [...new Set(['All', 'Indian authors', ...allCatalog.map((book) => book.genre!)])]
const sourceTabs: { id: StoreSourceFilter; label: string }[] = [
  { id: 'all', label: 'All sources' },
  { id: 'gutenberg', label: 'Project Gutenberg' },
  { id: 'standard', label: 'Standard Ebooks' },
  { id: 'openlibrary', label: 'Open Library' },
  { id: 'publisher', label: 'Open editions' },
]
const colors = ['#763e43', '#24514b', '#364766', '#96522b', '#563c58', '#45606c']

const olAccessLabel: Record<OpenLibraryAccess, string> = {
  public: 'Read free',
  borrowable: 'Borrow',
  preview: 'Preview',
  catalog: 'Catalog',
}

function hashString(value: string) {
  let hash = 0
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) >>> 0
  return hash
}

function Cover({ book }: { book: StoreBook }) {
  const num = Number(book.id) || hashString(book.id)
  const label = 'assets' in book ? book.genre : isStandardBook(book) ? 'Standard' : 'Nº ' + book.id
  return (
    <div aria-hidden className="relative flex h-36 w-24 shrink-0 flex-col justify-between overflow-hidden rounded-r-lg rounded-l-sm p-2.5 text-center text-amber-100 shadow-md"
      style={{ backgroundColor: colors[num % colors.length] }}>
      <span className="absolute inset-y-0 left-1 w-px bg-black/20 shadow-[1px_0_1px_#ffffff44]" />
      <span className="border-y border-current py-1 font-serif text-[9px] uppercase tracking-[.25em]">Folio</span>
      <svg viewBox="0 0 80 76" fill="none" stroke="currentColor" strokeWidth=".7">
        <circle cx={num % 2 ? 28 : 52} cy="23" r="12" fill="currentColor" />
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} d={`M0 ${36 + i * 2} Q20 ${16 + num % 18 + i * 3} 40 ${40 + i * 2} T80 ${30 + i * 2}`} />
        ))}
      </svg>
      <span className="truncate font-serif text-[10px] tracking-widest">{label}</span>
    </div>
  )
}

function OpenLibraryCover({ item }: { item: OpenLibraryResult }) {
  const [failed, setFailed] = useState(false)
  const num = hashString(item.key)
  if (item.coverUrl && !failed) {
    return (
      <img
        src={item.coverUrl}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-36 w-24 shrink-0 rounded-r-lg rounded-l-sm bg-paper-200 object-cover shadow-md"
      />
    )
  }
  return (
    <div aria-hidden className="relative flex h-36 w-24 shrink-0 flex-col justify-between overflow-hidden rounded-r-lg rounded-l-sm p-2.5 text-center text-amber-100 shadow-md"
      style={{ backgroundColor: colors[num % colors.length] }}>
      <span className="absolute inset-y-0 left-1 w-px bg-black/20 shadow-[1px_0_1px_#ffffff44]" />
      <span className="border-y border-current py-1 font-serif text-[9px] uppercase tracking-[.25em]">Folio</span>
      <svg viewBox="0 0 80 76" fill="none" stroke="currentColor" strokeWidth=".7">
        <circle cx={num % 2 ? 28 : 52} cy="23" r="12" fill="currentColor" />
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} d={`M0 ${36 + i * 2} Q20 ${16 + num % 18 + i * 3} 40 ${40 + i * 2} T80 ${30 + i * 2}`} />
        ))}
      </svg>
      <span className="font-serif text-[10px] tracking-widest">{item.year ?? 'Open Lib'}</span>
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
  onOpenBook: (book: BookRecord) => void
}

export function StoreView({ user, onOpenBook }: StoreProps) {
  const online = useAppStore((s) => s.isOnline)
  const library = useAppStore((s) => s.books)
  const [query, setQuery] = useState('')
  const [source, setSource] = useState<StoreSourceFilter>('all')
  const [genre, setGenre] = useState('All')
  const [format, setFormat] = useState<BookFormat | 'all'>('all')
  const [discovered, setDiscovered] = useState<Record<string, BookFormat[] | null>>({})
  const [results, setResults] = useState<{ term: string; page: number; books: StoreBook[]; hasNext: boolean }>()
  const [olResults, setOlResults] = useState<{ term: string; page: number; books: OpenLibraryResult[]; hasNext: boolean }>()
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<Map<string, string>>(new Map())
  const request = useRef<AbortController>()
  const prefix = 'store:' + user.uid + ':'

  const isOpenLibrary = source === 'openlibrary'
  const india = !isOpenLibrary && genre === 'Indian authors' && !results
  const activeTerm = isOpenLibrary ? olResults?.term : results?.term
  const indianSearch = activeTerm && (isOpenLibrary ? olResults?.page : results?.page) === 1 && (
    recentPicks.some((book) => matchesRelease(book, activeTerm)) ||
    indianAuthors.some((author) => author.toLowerCase().includes(activeTerm.toLowerCase()))
  )
  const showReleases = (isOpenLibrary && (!olResults || indianSearch)) || (!isOpenLibrary && format === 'all' && (india || indianSearch))

  const selection = isOpenLibrary ? [] : (results?.books ?? allCatalog.filter((book) =>
    matchesSource(book, source) &&
    (genre === 'All' || (book.genre === genre && (!india || matchesRelease({ ...book, category: 'Nonfiction' }, query))))
  ))
  const formatsFor = (book: StoreBook) => knownFormats(book) ?? discovered[book.id]
  const checking = selection.some((book) => formatsFor(book) === undefined)
  const books = selection.filter((book) => format === 'all' || formatsFor(book)?.includes(format))

  useEffect(() => {
    if (!results) return
    const controller = new AbortController()
    const pending = results.books.filter((book) => !knownFormats(book))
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
  }, [results])

  useEffect(() => {
    void localDb.meta.where('key').startsWith(prefix).toArray().then((rows) => {
      setSaved(new Map(rows.map(({ key, value }) => [key.slice(prefix.length), String(value)])))
    })
    return () => request.current?.abort()
  }, [prefix])

  function browse(category: string) {
    request.current?.abort()
    setSearching(false)
    setQuery('')
    setResults(undefined)
    setOlResults(undefined)
    setError('')
    setGenre(category)
    if (category === 'Indian authors') setFormat('all')
    if (isOpenLibrary) setSource('all')
  }

  function selectSource(next: StoreSourceFilter) {
    request.current?.abort()
    setSearching(false)
    setError('')
    setSource(next)
    setResults(undefined)
    setOlResults(undefined)
    setGenre('All')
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

      // All sources: query Project Gutenberg (+ publisher books) and Standard Ebooks together.
      const [mainRes, seRes] = await Promise.allSettled([
        searchStore(term, page, signal),
        searchStandardEbooks(term, page, signal),
      ])
      if (controller.signal.aborted) return
      const mainBooks = mainRes.status === 'fulfilled' ? mainRes.value.books : []
      const seBooks = seRes.status === 'fulfilled' ? seRes.value.books : []
      const combined = [...seBooks.slice(0, 4), ...mainBooks, ...seBooks.slice(4)]
      const hasNext =
        (mainRes.status === 'fulfilled' && mainRes.value.hasNext) ||
        (seRes.status === 'fulfilled' && seRes.value.hasNext)

      if (!combined.length && mainRes.status === 'rejected' && seRes.status === 'rejected') {
        throw mainRes.reason
      }
      let warning = mainRes.status === 'fulfilled' ? (mainRes.value.warning ?? '') : ''
      if (!warning && (mainRes.status === 'rejected' || seRes.status === 'rejected')) {
        warning = mainRes.status === 'rejected'
          ? 'Project Gutenberg search is busy. Showing Standard Ebooks matches.'
          : 'Standard Ebooks search is busy. Showing Project Gutenberg matches.'
      }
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
    const controller = new AbortController()
    request.current = controller
    const key = editionKey(edition, kind)
    setBusy(key)
    setError('')
    try {
      const file = await downloadEdition(edition, AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]), kind)
      if (controller.signal.aborted) return
      const { book } = await uploadBook(file, user, useAppStore.getState().books, {
        visibility: 'private',
        catalogMetadata: kind === 'pdf' ? {
          title: edition.title + ('assets' in edition && edition.pdfSample ? ' · Sample' : ''),
          author: edition.author,
        } : undefined,
      })
      await localDb.meta.put({ key: prefix + key, value: book.id })
      if (!controller.signal.aborted) {
        const state = useAppStore.getState()
        if (!state.books.some((item) => item.id === book.id)) state.setBooks([book, ...state.books])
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

  const activePagination = isOpenLibrary ? olResults : results

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
      <div className="rounded-3xl bg-paper-900 p-5 text-paper-50 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-amber-300">
              Free ebooks · EPUB, PDF &amp; Open Archives
            </p>
            <h1 className="mt-1 font-serif text-3xl sm:text-4xl">Book Store</h1>
          </div>
          <form className="flex w-full items-center gap-2 rounded-xl bg-white p-1.5 pl-3 text-paper-900 focus-within:ring-2 focus-within:ring-amber-300 sm:max-w-md"
            onSubmit={(event) => { event.preventDefault(); if (!busy && online) void search(query.trim()) }}>
            <Search className="h-4 w-4 shrink-0" />
            <input type="search" aria-label="Search by title or author"
              placeholder={
                india ? 'Filter titles, authors or fiction'
                  : isOpenLibrary ? 'Search 3M+ books on Open Library'
                    : 'Search by title or author'
              }
              className="min-w-0 flex-1 text-sm outline-none" value={query} maxLength={120}
              onChange={(event) => setQuery(event.target.value)} />
            {india ? (
              <button type="button" onClick={() => setQuery('')} className="rounded-lg bg-amber-300 px-3 py-2 text-xs font-semibold">
                Clear
              </button>
            ) : <button disabled={!online || !!busy || searching} className="rounded-lg bg-amber-300 px-3 py-2 text-xs font-semibold disabled:opacity-60">
              {searching ? 'Searching…' : 'Search'}
            </button>}
          </form>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs leading-relaxed text-paper-200">
          <p>
            {user.isGuest ? 'Books are saved in this browser.' : 'New books use your preferred storage and are saved privately.'}
            {' '}Check local copyright rules for US public-domain editions.
          </p>
          <a href="#store-sources" className="shrink-0 font-semibold text-amber-300 hover:underline">
            View all 5 sources ↓
          </a>
        </div>
      </div>

      {/* Source filter tabs */}
      <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Book source">
        {sourceTabs.map((tab) => (
          <button
            key={tab.id}
            disabled={!!busy}
            aria-pressed={source === tab.id}
            onClick={() => selectSource(tab.id)}
            className="rounded-full border border-paper-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-paper-700 transition hover:border-paper-700 aria-pressed:border-amber-700 aria-pressed:bg-amber-100 aria-pressed:text-amber-950"
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!isOpenLibrary && (
        <div className="my-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1 rounded-xl bg-paper-200/70 p-1" role="group" aria-label="Book format">
            {(['all', 'epub', 'pdf'] as const).map((kind) => (
              <button key={kind} disabled={!!busy} aria-pressed={kind === format} onClick={() => setFormat(kind)}
                className="rounded-lg px-3 py-2 text-xs font-semibold aria-pressed:bg-white aria-pressed:shadow-sm">
                {kind === 'all' ? 'All formats' : kind.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {genres.map((name) => (
              <button key={name} disabled={!!busy} aria-pressed={!results && genre === name} onClick={() => browse(name)}
                className="rounded-full border border-paper-200 bg-white px-3 py-1.5 text-xs font-medium text-paper-700 hover:border-paper-700 aria-pressed:bg-paper-900 aria-pressed:text-white">
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      {isOpenLibrary && (
        <div className="my-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-paper-200 bg-paper-100/70 px-4 py-3 text-xs text-paper-700">
          <p>
            Search Open Library’s catalog of 3M+ books. Listings open on <span className="font-semibold text-paper-900">openlibrary.org</span> for online reading, previews, or Internet Archive borrowing.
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
      )}

      {!online && <p role="status" className="mb-4 text-sm">Offline. Connect to search and download new books.</p>}
      {error && <div role="alert" className="sticky top-28 z-10 mb-4 flex items-center justify-between gap-2 rounded-xl bg-amber-100 p-3 text-sm text-amber-950 sm:top-16">
        {error}<button className="font-semibold" onClick={() => setError('')}>Dismiss</button>
      </div>}
      {showReleases && <IndianReleases term={india ? query : activeTerm ?? ''} online={online} />}

      {isOpenLibrary ? (
        <>
          {olResults && (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 aria-live="polite" className="break-words font-serif text-xl font-semibold">
                  Open Library results for “{olResults.term}”
                </h2>
                <span className="text-xs text-paper-700">Page {olResults.page}</span>
              </div>
              {!olResults.books.length && (
                <p className="py-10 text-center text-sm text-paper-700">No Open Library matches. Try another title or author.</p>
              )}
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {olResults.books.map((item) => (
                  <article key={item.key} className="flex gap-4 rounded-2xl border border-paper-200 bg-white p-4">
                    <OpenLibraryCover item={item} />
                    <div className="flex min-w-0 flex-1 flex-col items-start">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-900">
                        {olAccessLabel[item.access]}
                      </span>
                      <h3 className="mt-1.5 line-clamp-3 break-words font-serif text-base font-bold leading-tight" title={item.title}>
                        {item.title}
                      </h3>
                      <p className="mb-3 mt-1 line-clamp-2 break-words text-xs text-paper-700" title={item.author}>
                        {item.author}{item.year ? ' · ' + item.year : ''}
                      </p>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-auto inline-flex items-center gap-1.5 rounded-lg bg-paper-100 px-3 py-2 text-xs font-semibold text-paper-900 hover:bg-amber-200"
                      >
                        Open on Open Library
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          {(!showReleases || !!books.length) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 aria-live="polite" className="break-words font-serif text-xl font-semibold">
                {showReleases ? 'Read in Folio' : results ? 'Results for “' + results.term + '”' : genre === 'All' ? (source === 'all' ? 'Featured books' : sourceTabs.find((t) => t.id === source)?.label) : genre}
              </h2>
              <span className="text-xs text-paper-700">{results ? 'Page ' + results.page : books.length + ' books'}{checking && ' · Checking formats…'}</span>
            </div>
          )}
          {!showReleases && !books.length && !checking && <p className="py-12 text-center text-sm">
            {source === 'standard' && format === 'pdf'
              ? 'Standard Ebooks offers proofread EPUB editions. Switch to All formats or EPUB.'
              : format === 'all'
                ? 'No matches. Try a different title or author.'
                : 'No matching editions on this page. Try all formats or another selection.'}
          </p>}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {books.map((book) => {
              const formats = formatsFor(book)
              const { name: sourceName, url } = sourceInfo(book)
              return (
                <article key={book.id} className="flex gap-4 rounded-2xl border border-paper-200 bg-white p-4">
                  <Cover book={book} />
                  <div className="flex min-w-0 flex-1 flex-col items-start">
                    <a href={url} target="_blank" rel="noopener noreferrer"
                      aria-label={'View ' + book.title + ' on ' + sourceName}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-amber-800 hover:underline">
                      {sourceName} <ExternalLink className="h-3 w-3" />
                    </a>
                    <h3 className="mt-1 line-clamp-3 break-words font-serif text-base font-bold leading-tight" title={book.title}>{book.title}</h3>
                    <p className="mb-3 mt-1 line-clamp-2 break-words text-xs text-paper-700" title={book.author}>{book.author}</p>
                    {('assets' in book || isStandardBook(book)) && <p className="mb-2 text-[10px] text-paper-700">{book.license}</p>}
                    <div className="mt-auto flex flex-wrap gap-2">
                      {formats === undefined ? (
                        <span className="text-xs text-paper-700">Checking formats…</span>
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
                          <button key={kind} onClick={() => void read(book, kind, existing)}
                            aria-label={(existing ? 'Open ' : 'Save and read ') + label + ' of ' + book.title}
                            disabled={!!busy || searching || (!online && !existing?.cachedLocally)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-paper-100 px-2.5 py-2 text-xs font-semibold hover:bg-amber-200 disabled:opacity-60">
                            <Icon className={'h-3.5 w-3.5 ' + (loading ? 'animate-spin' : '')} />
                            {loading ? 'Preparing…' : existing ? 'Open ' + label : label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}

      {activePagination && (activePagination.page > 1 || activePagination.hasNext) && (
        <div className="mt-5 flex justify-center gap-5 text-sm font-semibold">
          {[-1, 1].map((step) => (
            <button key={step} disabled={!!busy || searching || !online || (step < 0 ? activePagination.page === 1 : !activePagination.hasNext)}
              onClick={() => void search(activePagination.term, activePagination.page + step)}
              className="flex items-center gap-1 rounded-xl bg-white px-4 py-2 disabled:opacity-40">
              {step < 0 ? 'Previous' : 'Next'}<ArrowRight className={'h-4 w-4 ' + (step < 0 ? 'rotate-180' : '')} />
            </button>
          ))}
        </div>
      )}

      <StoreSources
        activeSource={source}
        searchTerm={activeTerm ?? query}
        onSelectSource={selectSource}
      />
    </main>
  )
}
