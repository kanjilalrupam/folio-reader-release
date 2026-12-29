export type OpenLibraryAccess = 'public' | 'borrowable' | 'preview' | 'catalog'

export interface OpenLibraryResult {
  key: string
  title: string
  author: string
  year?: number
  access: OpenLibraryAccess
  coverUrl?: string
  url: string
}

interface RawDoc {
  key?: string
  title?: string
  author_name?: string[]
  first_publish_year?: number
  ebook_access?: string
  cover_i?: number
}

const workKeyPattern = /^\/works\/OL\d+W$/
const pageSize = 12

function mapAccess(value?: string): OpenLibraryAccess {
  if (value === 'public') return 'public'
  if (value === 'borrowable') return 'borrowable'
  if (value === 'printdisabled') return 'preview'
  return 'catalog'
}

export function openLibraryCoverUrl(coverId?: number) {
  if (!coverId || !Number.isInteger(coverId) || coverId <= 0) return undefined
  return `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`
}

export async function searchOpenLibrary(term: string, page: number, signal: AbortSignal) {
  const query = term.trim()
  if (!query) throw new Error('Enter a title or author to search Open Library.')
  const params = new URLSearchParams({
    q: query,
    fields: 'key,title,author_name,first_publish_year,ebook_access,cover_i',
    limit: String(pageSize),
    page: String(page),
  })
  const response = await fetch('https://openlibrary.org/search.json?' + params, {
    signal,
    credentials: 'omit',
  })
  if (!response.ok) throw new Error('Open Library search is unavailable. Try again shortly.')
  const data: { docs?: RawDoc[]; numFound?: number } = await response.json()
  const seen = new Set<string>()
  const books: OpenLibraryResult[] = []
  for (const doc of data.docs ?? []) {
    if (!doc.key || !workKeyPattern.test(doc.key) || !doc.title || seen.has(doc.key)) continue
    seen.add(doc.key)
    books.push({
      key: doc.key,
      title: doc.title.trim(),
      author: doc.author_name?.slice(0, 2).join(', ') || 'Unknown author',
      year: typeof doc.first_publish_year === 'number' ? doc.first_publish_year : undefined,
      access: mapAccess(doc.ebook_access),
      coverUrl: openLibraryCoverUrl(doc.cover_i),
      url: 'https://openlibrary.org' + doc.key,
    })
  }
  const total = typeof data.numFound === 'number' ? data.numFound : 0
  return {
    books,
    hasNext: page * pageSize < Math.min(1000, total),
  }
}
