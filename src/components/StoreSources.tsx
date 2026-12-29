import { ArrowUpRight, BookOpen, ExternalLink, Globe, Library, Search } from 'lucide-react'
import { sourceLink, storeSources, type StoreSource, type StoreSourceFilter } from '../lib/storeSources'

interface StoreSourcesProps {
  activeSource: StoreSourceFilter
  searchTerm?: string
  onSelectSource: (source: StoreSourceFilter) => void
}

function SourceIcon({ id }: { id: StoreSource['id'] }) {
  if (id === 'standard') return <BookOpen className="h-4 w-4 text-amber-800" />
  if (id === 'openlibrary') return <Library className="h-4 w-4 text-amber-800" />
  if (id === 'manybooks') return <Search className="h-4 w-4 text-amber-800" />
  return <Globe className="h-4 w-4 text-amber-800" />
}

const shortTag: Record<StoreSource['id'], string> = {
  gutenberg: 'In-app · EPUB & PDF',
  standard: 'In-app · Proofread EPUB',
  openlibrary: 'Live search · Borrow',
  manybooks: 'External catalog',
  bdebooks: 'External · EPUB & PDF',
}

export function StoreSources({ activeSource, searchTerm, onSelectSource }: StoreSourcesProps) {
  const query = searchTerm?.trim()

  return (
    <section id="store-sources" className="mt-10 scroll-mt-24">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-serif text-xl font-semibold text-paper-900">Book sources</h2>
          <p className="mt-0.5 text-xs text-paper-700">
            {query
              ? `Search “${query}” across integrated and external archives.`
              : 'Free public-domain archives and open libraries. Curated publisher titles appear under Open editions.'}
          </p>
        </div>
      </div>

      <ul className="divide-y divide-paper-200/80 overflow-hidden rounded-2xl border border-paper-200 bg-white">
        {storeSources.map((source) => {
          const isActive = source.filter && activeSource === source.filter
          const href = sourceLink(source, query)
          const externalText = query && source.searchUrl ? 'Search site' : 'Visit'

          return (
            <li
              key={source.id}
              className={`flex flex-col gap-3 px-4 py-3.5 transition sm:flex-row sm:items-center sm:gap-4 sm:px-5 ${
                isActive ? 'bg-amber-50/60' : 'hover:bg-paper-50/70'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-paper-100 sm:mt-0">
                  <SourceIcon id={source.id} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="font-serif text-[15px] font-semibold leading-tight text-paper-900">
                      {source.name}
                    </h3>
                    <span className="rounded-full bg-paper-100 px-2 py-0.5 text-[10px] font-medium text-paper-700">
                      {shortTag[source.id]}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-paper-700 sm:line-clamp-1">
                    {source.description}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 pl-12 sm:pl-0">
                {source.filter ? (
                  <>
                    <button
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => onSelectSource(source.filter!)}
                      className={`inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        isActive
                          ? 'bg-paper-900 text-paper-50'
                          : 'bg-paper-900/5 text-paper-900 hover:bg-amber-200/80'
                      }`}
                    >
                      {isActive ? 'Browsing' : source.id === 'openlibrary' ? 'Search' : 'Browse'}
                    </button>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={query && source.searchUrl ? `Search ${source.name}` : `Visit ${source.name}`}
                      title={query && source.searchUrl ? `Search ${source.name}` : `Visit ${source.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-paper-200 text-paper-700 transition hover:border-paper-300 hover:bg-paper-100 hover:text-paper-900"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </>
                ) : (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-white px-3 py-1.5 text-xs font-medium text-paper-900 transition hover:border-paper-700 hover:bg-paper-50"
                  >
                    {externalText} {source.name}
                    <ArrowUpRight className="h-3.5 w-3.5 text-paper-700" />
                  </a>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
