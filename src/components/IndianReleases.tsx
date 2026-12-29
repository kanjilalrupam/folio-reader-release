import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { OpenLibraryResult } from '../lib/openLibrary'
import { ExternalLink } from 'lucide-react'
import {
  fetchRecentReleases, matchesRelease, recentPicks, releaseLink,
} from '../lib/indianBooks'

const languageNames = new Intl.DisplayNames(['en'], { type: 'language' })

export function IndianReleases({ term, online, saveAction }: {
  term: string
  online: boolean
  saveAction: (edition: OpenLibraryResult) => ReactNode
}) {
  const [category, setCategory] = useState('All')
  const [books, setBooks] = useState(recentPicks)
  const [status, setStatus] = useState('Checking Open Library…')

  useEffect(() => {
    if (!online) return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
    fetchRecentReleases(signal).then((data) => {
      if (controller.signal.aborted) return
      setBooks(data)
      setStatus(data.some((item) => item.work) ? 'Open Library and curated picks' : 'Curated picks')
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('Live catalog unavailable · Curated picks')
    })
    return () => controller.abort()
  }, [online])

  const matches = books.filter((book) => matchesRelease(book, term) && (category === 'All' || book.category === category))

  return (
    <section className="mb-6 rounded-2xl border border-paper-200 bg-paper-100 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-xl font-semibold">Recent Indian releases</h2>
        <span role="status" className="text-xs text-paper-700">{online ? status : 'Offline · Saved listings'}</span>
      </div>
      <p className="mb-4 mt-1 text-xs leading-relaxed text-paper-700">
        Fiction and nonfiction from selected authors, newest first. Check Open Library for previews or borrowing options.
        These listings open outside Chapter Connect.
      </p>
      <div className="mb-3 flex gap-2" role="group" aria-label="Indian release category">
        {['All', 'Fiction', 'Nonfiction'].map((name) =>
          <button key={name} aria-pressed={category === name} onClick={() => setCategory(name)}
            className="rounded-full border border-paper-200 px-3 py-1 text-xs aria-pressed:bg-paper-900 aria-pressed:text-white">{name}</button>)}
      </div>
      {!matches.length && <p className="text-sm">No recent listings match this search.</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {matches.map((book) => (
          <article key={book.author + book.title} className="rounded-xl border border-paper-200 bg-white p-3"><a href={releaseLink(book)} target="_blank" rel="noreferrer"
            className="group flex items-start gap-3 hover:text-amber-800">
            <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950">{book.year}</span>
            <span className="min-w-0 flex-1">
              <span className="block break-words font-serif text-sm font-bold group-hover:underline">{book.title}</span>
              <span className="mt-1 block text-xs text-paper-700">{book.author}{book.category && ' · ' + book.category}</span>
              <span className="mt-1 block text-xs text-paper-700">{book.languages?.length ? book.languages.map(code => languageNames.of(code)).join(', ') : 'Language unlisted'} · {book.work ? 'Open Library' : 'Curated pick'}</span>
              <span className="mt-2 block text-xs font-semibold">View on Open Library</span>
            </span>
            <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-800" />
          </a>
          {saveAction({ key: book.work ?? releaseLink(book), title: book.title, author: book.author, year: book.year, access: 'catalog', url: releaseLink(book) })}
          </article>
        ))}
      </div>
    </section>
  )
}
