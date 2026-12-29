import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Download, ExternalLink, Loader2, Search } from 'lucide-react'
import {
  discoverFormats, downloadEdition, editionKey, featured, knownFormats, searchStore, type StoreBook,
} from '../lib/bookStore'
import { IndianReleases } from './IndianReleases'
import { indianAuthors, matchesRelease, recentPicks } from '../lib/indianBooks'
import { localDb } from '../lib/db'
import { uploadBook } from '../lib/repository'
import { useAppStore } from '../store/useAppStore'
import type { AppUser, BookFormat, BookRecord } from '../types'

const genres = [...new Set(['All', 'Indian authors', ...featured.map((book) => book.genre!)])]
const colors = ['#763e43', '#24514b', '#364766', '#96522b', '#563c58', '#45606c']

function Cover({ book }: { book: StoreBook }) {
  const id = Number(book.id) || book.id.length
  return (
    <div aria-hidden className="relative flex h-36 w-24 shrink-0 flex-col justify-between overflow-hidden rounded-r-lg rounded-l-sm p-2.5 text-center text-amber-100 shadow-md"
      style={{ backgroundColor: colors[id % colors.length] }}>
      <span className="absolute inset-y-0 left-1 w-px bg-black/20 shadow-[1px_0_1px_#ffffff44]" />
      <span className="border-y border-current py-1 font-serif text-[9px] uppercase tracking-[.25em]">Folio</span>
      <svg viewBox="0 0 80 76" fill="none" stroke="currentColor" strokeWidth=".7">
        <circle cx={id % 2 ? 28 : 52} cy="23" r="12" fill="currentColor" />
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} d={`M0 ${36 + i * 2} Q20 ${16 + id % 18 + i * 3} 40 ${40 + i * 2} T80 ${30 + i * 2}`} />
        ))}
      </svg>
      <span className="font-serif text-[10px] tracking-widest">{'assets' in book ? book.genre : 'Nº ' + book.id}</span>
    </div>
  )
}

function requestError(err: unknown) {
  if (err instanceof TypeError || (err instanceof DOMException && err.name === 'TimeoutError')) {
    return 'Could not reach the catalog. Check your connection and try again.'
  }
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.'
}

interface StoreProps {
  user: AppUser
  onOpenBook: (book: BookRecord) => void
}

export function StoreView({ user, onOpenBook }: StoreProps) {
  const online = useAppStore((s) => s.isOnline)
  const library = useAppStore((s) => s.books)
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState('All')
  const [format, setFormat] = useState<BookFormat | 'all'>('all')
  const [discovered, setDiscovered] = useState<Record<string, BookFormat[] | null>>({})
  const [results, setResults] = useState<{ term: string; page: number; books: StoreBook[]; hasNext: boolean }>()
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<Map<string, string>>(new Map())
  const request = useRef<AbortController>()
  const prefix = 'store:' + user.uid + ':'
  const india = genre === 'Indian authors' && !results
  const indianSearch = results && results.page === 1 && (
    recentPicks.some((book) => matchesRelease(book, results.term)) ||
    indianAuthors.some((author) => author.toLowerCase().includes(results.term.toLowerCase()))
  )
  const showReleases = format === 'all' && (india || indianSearch)
  const selection = results?.books ?? featured.filter((book) =>
    genre === 'All' || (book.genre === genre && (!india || matchesRelease({ ...book, category: 'Nonfiction' }, query)))
  )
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
    setError('')
    setGenre(category)
    if (category === 'Indian authors') setFormat('all')
  }

  async function search(term: string, page = 1) {
    if (india) return
    if (!term) return browse('All')
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setError('')
    setSearching(true)
    try {
      const data = await searchStore(term, page, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      if (!controller.signal.aborted) {
        setDiscovered({})
        setResults({ ...data, term, page })
        setError(data.warning ?? '')
        window.scrollTo(0, 0)
      }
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

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
      <div className="rounded-3xl bg-paper-900 p-5 text-paper-50 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-amber-300">Free ebooks · EPUB &amp; PDF</p>
            <h1 className="mt-1 font-serif text-3xl sm:text-4xl">Book Store</h1>
          </div>
          <form className="flex w-full items-center gap-2 rounded-xl focus-within:ring-2 focus-within:ring-amber-300 bg-white p-1.5 pl-3 text-paper-900 sm:max-w-md"
            onSubmit={(event) => { event.preventDefault(); if (!busy && online) void search(query.trim()) }}>
            <Search className="h-4 w-4 shrink-0" />
            <input type="search" aria-label="Search by title or author" placeholder={india ? 'Filter titles, authors or fiction' : 'Search by title or author'}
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
        <p className="mt-2 text-xs leading-relaxed text-paper-200">
          {user.isGuest ? 'Books are saved in this browser.' : 'New books use your preferred storage and are saved privately.'}
          {' '}Choose a format to save and read. Check local copyright rules for US public-domain books.
        </p>
      </div>

      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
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
      {!online && <p role="status" className="mb-4 text-sm">Offline. Connect to search and download new books.</p>}
      {error && <div role="alert" className="sticky top-28 z-10 mb-4 flex items-center justify-between gap-2 rounded-xl bg-amber-100 p-3 text-sm text-amber-950 sm:top-16">
        {error}<button className="font-semibold" onClick={() => setError('')}>Dismiss</button>
      </div>}
      {showReleases && <IndianReleases term={india ? query : results?.term ?? ''} online={online} />}
      {(!showReleases || !!books.length) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 aria-live="polite" className="break-words font-serif text-xl font-semibold">
            {showReleases ? 'Read in Folio' : results ? 'Results for “' + results.term + '”' : genre === 'All' ? 'Featured books' : genre}
          </h2>
          <span className="text-xs text-paper-700">{results ? 'Page ' + results.page : books.length + ' books'}{checking && ' · Checking formats…'}</span>
        </div>
      )}
      {!showReleases && !books.length && !checking && <p className="py-12 text-center text-sm">
        {format === 'all' ? 'No matches. Try a different title or author.' : 'No matching editions on this page. Try all formats or another selection.'}
      </p>}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {books.map((book) => {
          const formats = formatsFor(book)
          const source = 'assets' in book ? book.publisher : 'Project Gutenberg'
          const url = 'assets' in book ? 'https://github.com/' + book.repo : 'https://www.gutenberg.org/ebooks/' + book.id
          return (
            <article key={book.id} className="flex gap-4 rounded-2xl border border-paper-200 bg-white p-4">
              <Cover book={book} />
              <div className="flex min-w-0 flex-1 flex-col items-start">
                <a href={url} target="_blank" rel="noreferrer"
                  aria-label={'View ' + book.title + ' on ' + source}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-amber-800 hover:underline">
                  {source} <ExternalLink className="h-3 w-3" />
                </a>
                <h3 className="mt-1 line-clamp-3 break-words font-serif text-base font-bold leading-tight" title={book.title}>{book.title}</h3>
                <p className="mb-3 mt-1 line-clamp-2 break-words text-xs text-paper-700" title={book.author}>{book.author}</p>
                {'assets' in book && <p className="mb-2 text-[10px] text-paper-700">{book.license}</p>}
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
      {results && (results.page > 1 || results.hasNext) && (
        <div className="mt-5 flex justify-center gap-5 text-sm font-semibold">
          {[-1, 1].map((step) => (
            <button key={step} disabled={!!busy || searching || !online || (step < 0 ? results.page === 1 : !results.hasNext)}
              onClick={() => void search(results.term, results.page + step)}
              className="flex items-center gap-1 rounded-xl bg-white px-4 py-2 disabled:opacity-40">
              {step < 0 ? 'Previous' : 'Next'}<ArrowRight className={'h-4 w-4 ' + (step < 0 ? 'rotate-180' : '')} />
            </button>
          ))}
        </div>
      )}
    </main>
  )
}
