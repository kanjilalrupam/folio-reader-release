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

export function StoreSources({ activeSource, searchTerm, onSelectSource }: StoreSourcesProps) {
  const query = searchTerm?.trim()

  return (
    <section id="store-sources" className="mt-10 scroll-mt-24 rounded-3xl border border-paper-200 bg-paper-100/80 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-amber-800">
            Free public domain &amp; open archives
          </p>
          <h2 className="mt-1 font-serif text-xl font-semibold text-paper-900 sm:text-2xl">
            Book sources
          </h2>
        </div>
        <p className="text-xs text-paper-700">
          {query
            ? `Search “${query}” across integrated and external catalogs.`
            : 'Browse integrated catalogs inside Folio or visit external libraries.'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {storeSources.map((source) => {
          const isActive = source.filter && activeSource === source.filter
          const href = sourceLink(source, query)
          const externalLabel = query && source.searchUrl ? `Search ${source.name}` : 'Visit catalog'

          return (
            <article
              key={source.id}
              className={`flex flex-col rounded-2xl border bg-white p-4 transition ${
                isActive
                  ? 'border-amber-600 ring-1 ring-amber-300'
                  : 'border-paper-200 hover:border-paper-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50">
                    <SourceIcon id={source.id} />
                  </span>
                  <div>
                    <h3 className="font-serif text-base font-semibold leading-tight text-paper-900">
                      {source.name}
                    </h3>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-800">
                      {source.badge}
                    </span>
                  </div>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-paper-700">
                {source.description}
              </p>

              <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                {source.filter && (
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onSelectSource(source.filter!)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? 'bg-paper-900 text-paper-50'
                        : 'bg-paper-100 text-paper-900 hover:bg-amber-200'
                    }`}
                  >
                    {isActive ? 'Browsing in Folio' : source.id === 'openlibrary' ? 'Search in Folio' : 'Browse in Folio'}
                  </button>
                )}
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    source.filter
                      ? 'text-paper-700 hover:bg-paper-100 hover:text-paper-900'
                      : 'bg-paper-100 font-semibold text-paper-900 hover:bg-amber-200'
                  }`}
                >
                  {externalLabel}
                  {source.filter ? <ExternalLink className="h-3 w-3" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                </a>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
