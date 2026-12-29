export type StoreSourceFilter = 'all' | 'gutenberg' | 'standard' | 'openlibrary' | 'publisher'

export interface StoreSource {
  id: 'gutenberg' | 'standard' | 'openlibrary' | 'manybooks' | 'bdebooks'
  name: string
  url: string
  badge: string
  description: string
  filter?: StoreSourceFilter
  searchUrl?: (term: string) => string
}

export const storeSources: StoreSource[] = [
  {
    id: 'gutenberg',
    name: 'Project Gutenberg',
    url: 'https://www.gutenberg.org/',
    badge: 'In-app · EPUB & PDF',
    description: 'Volunteer-run catalog of 79,824+ free ebooks with no fees, registration, or apps required, plus links to LibriVox audio.',
    filter: 'gutenberg',
    searchUrl: (term) => 'https://www.gutenberg.org/ebooks/search/?' + new URLSearchParams({ query: term }),
  },
  {
    id: 'standard',
    name: 'Standard Ebooks',
    url: 'https://standardebooks.org/ebooks',
    badge: 'In-app · Proofread EPUB',
    description: 'Open-source, proofread editions of public-domain works built with modern typography, popup footnotes, and clean EPUB formatting.',
    filter: 'standard',
    searchUrl: (term) => 'https://standardebooks.org/ebooks?' + new URLSearchParams({ query: term }),
  },
  {
    id: 'openlibrary',
    name: 'Open Library',
    url: 'https://openlibrary.org/',
    badge: 'Live search · Borrow & read',
    description: 'Editable catalog offering free reading and borrowing across more than 3 million books, alongside broader Internet Archive lending.',
    filter: 'openlibrary',
    searchUrl: (term) => 'https://openlibrary.org/search?' + new URLSearchParams({ q: term }),
  },
  {
    id: 'manybooks',
    name: 'Manybooks',
    url: 'https://manybooks.net/',
    badge: 'External catalog',
    description: 'Genre-sorted archive of 50,000+ free ebooks and discounted titles.',
    searchUrl: (term) => 'https://manybooks.net/search-book?' + new URLSearchParams({ search: term }),
  },
  {
    id: 'bdebooks',
    name: 'BDeBooks',
    url: 'https://bdebooks.com/en/ebooks/',
    badge: 'External · EPUB & PDF',
    description: 'Free ebook library offering thousands of PDF and EPUB books across fiction, nonfiction, classics, and audiobooks to read online or download.',
  },
]

export function sourceLink(source: StoreSource, term?: string) {
  const query = term?.trim()
  return query && source.searchUrl ? source.searchUrl(query) : source.url
}
