import type { BookFormat } from '../types'
import { makeTextEpub } from './textEpub.ts'
import { publisherBooks, type PublisherBook } from './publisherBooks.ts'
import { downloadStandardEpub, type StandardBook } from './standardEbooks.ts'

export type StoreBook = GutenbergBook | PublisherBook | StandardBook

export function isStandardBook(book: StoreBook): book is StandardBook {
  return 'source' in book && book.source === 'standard'
}

interface GutenbergBook {
  id: string
  repo: string
  title: string
  author: string
  genre?: string
}

// These text editions have both a Project Gutenberg rights record and a UTF-8/ASCII file.
const picks: [string, string, string, string][] = [
  ['Pride-and-Prejudice_1342', 'Pride and Prejudice', 'Jane Austen', 'Romance'],
  ['Alice-s-Adventures-in-Wonderland_11', 'Alice’s Adventures in Wonderland', 'Lewis Carroll', 'Fantasy'],
  ['The-Adventures-of-Sherlock-Holmes_1661', 'The Adventures of Sherlock Holmes', 'Arthur Conan Doyle', 'Mystery'],
  ['The-Time-Machine_35', 'The Time Machine', 'H. G. Wells', 'Sci-Fi'],
  ['Dracula_345', 'Dracula', 'Bram Stoker', 'Gothic'],
  ['The-Wonderful-Wizard-of-Oz_55', 'The Wonderful Wizard of Oz', 'L. Frank Baum', 'Fantasy'],
  ['The-Hound-of-the-Baskervilles_2852', 'The Hound of the Baskervilles', 'Arthur Conan Doyle', 'Mystery'],
  ['The-War-of-the-Worlds_36', 'The War of the Worlds', 'H. G. Wells', 'Sci-Fi'],
  ['Emma_158', 'Emma', 'Jane Austen', 'Romance'],
  ['Mansfield-Park_141', 'Mansfield Park', 'Jane Austen', 'Romance'],
  ['Sense-and-Sensibility_161', 'Sense and Sensibility', 'Jane Austen', 'Romance'],
  ['Persuasion_105', 'Persuasion', 'Jane Austen', 'Romance'],
  ['Wuthering-Heights_768', 'Wuthering Heights', 'Emily Brontë', 'Gothic'],
  ['The-Picture-of-Dorian-Gray_174', 'The Picture of Dorian Gray', 'Oscar Wilde', 'Gothic'],
  ['The-Secret-Garden_113', 'The Secret Garden', 'Frances Hodgson Burnett', 'Classics'],
  ['A-Tale-of-Two-Cities_98', 'A Tale of Two Cities', 'Charles Dickens', 'Classics'],
  ['The-Call-of-the-Wild_215', 'The Call of the Wild', 'Jack London', 'Adventure'],
  ['White-Fang_910', 'White Fang', 'Jack London', 'Adventure'],
  ['The-Jungle-Book_236', 'The Jungle Book', 'Rudyard Kipling', 'Adventure'],
  ['The-Island-of-Doctor-Moreau_159', 'The Island of Doctor Moreau', 'H. G. Wells', 'Sci-Fi'],
  ['The-Mysterious-Affair-at-Styles_863', 'The Mysterious Affair at Styles', 'Agatha Christie', 'Mystery'],
  ['The-Moonstone_155', 'The Moonstone', 'Wilkie Collins', 'Mystery'],
  ['A-Study-in-Scarlet_244', 'A Study in Scarlet', 'Arthur Conan Doyle', 'Mystery'],
  ['The-Wind-in-the-Willows_289', 'The Wind in the Willows', 'Kenneth Grahame', 'Fantasy'],
  ['Through-the-Looking-Glass_12', 'Through the Looking-Glass', 'Lewis Carroll', 'Fantasy'],
  ['The-Prince_1232', 'The Prince', 'Niccolò Machiavelli', 'Philosophy'],
  ['The-Republic_1497', 'The Republic', 'Plato', 'Philosophy'],
  ['Meditations_2680', 'Meditations', 'Marcus Aurelius', 'Philosophy'],
  ['The-Art-of-War_132', 'The Art of War', 'Sun Tzu', 'Philosophy'],
]

const classics: GutenbergBook[] = picks.map(([repo, title, author, genre]) => ({
  id: repo.split('_').pop()!, repo, title, author, genre,
}))
export const featured: StoreBook[] = [
  ...classics.slice(0, 3), ...publisherBooks, ...classics.slice(3),
]

export function editionKey(book: StoreBook, format: BookFormat) {
  // Preserve the IDs used for EPUB imports before PDF support.
  return format === 'epub' ? book.id : book.id + ':pdf'
}

export function knownFormats(book: StoreBook): BookFormat[] | undefined {
  if ('assets' in book) return Object.keys(book.assets) as BookFormat[]
  if (isStandardBook(book)) return ['epub']
  if (['1342', '11', '158', '141', '161'].includes(book.id)) return ['epub', 'pdf']
  if (classics.some((pick) => pick.id === book.id)) return ['epub']
  return undefined
}

const pageSize = 12

interface SearchItem {
  name: string
  description: string | null
  owner: { login: string }
}

function parseResult(item: SearchItem): StoreBook[] {
  const match = /^[\w.-]+_(\d+)$/.exec(item.name)
  if (!match || item.owner.login.toLowerCase() !== 'gitenberg') return []
  const id = match[1]
  const pick = classics.find((book) => book.id === id)
  if (pick) return [pick]

  const description = (item.description ?? '').replace(/\s+is a Project Gutenberg book[\s\S]*/i, '').trim()
  const [title, author] = description.split(/ by (?!.* by )/i)
  return [{
    id, repo: item.name,
    title: title || item.name.replace(/_\d+$/, '').replace(/-+/g, ' '),
    author: author || 'Unknown author',
  }]
}

export async function searchStore(term: string, page: number, signal: AbortSignal) {
  // Strip search operators so the query stays scoped to the GITenberg collection.
  const words = term.normalize().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ')
  if (!words) throw new Error('Enter a title or author to search.')
  const local = page === 1 ? publisherBooks.filter((book) => {
    const description = [book.title, book.author, book.publisher, book.genre].join(' ').toLowerCase()
    return words.toLowerCase().split(' ').every((word) => description.includes(word))
  }) : []
  const params = new URLSearchParams({
    q: 'org:GITenberg ' + words, per_page: String(pageSize), page: String(page),
  })
  const response = await fetch('https://api.github.com/search/repositories?' + params, { signal })
    .catch((err) => {
      if (signal.aborted || !local.length) throw err
      return null
    })
  if (!response?.ok && local.length) {
    return { books: local, hasNext: false, warning: 'Live search is unavailable. Showing matching featured titles.' }
  }
  if (!response) throw new Error('Catalog search is unavailable.')
  if ([403, 429].includes(response.status)) {
    throw new Error('Catalog search is busy. Try again in a minute or browse the collection.')
  }
  if (!response.ok) throw new Error('Catalog search is unavailable. Please try again.')
  const data: { items: SearchItem[]; total_count: number } = await response.json()
  return {
    books: [...local, ...data.items.flatMap(parseResult)],
    hasNext: page * pageSize < Math.min(1000, data.total_count),
  }
}

const unavailable = 'This edition has no supported plain text. Try another edition.'

async function fetchFile(url: string, signal: AbortSignal, limit: number, integrity?: string) {
  const response = await fetch(url, { signal, integrity, credentials: 'omit' })
  if (response.status === 404) return new Blob()
  if (!response.ok || !response.body) throw new Error('This download is unavailable. Try again later.')
  const reader = response.body.getReader()
  const chunks: BlobPart[] = []
  let bytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) return new Blob(chunks)
    bytes += value.length
    if (bytes > limit) {
      await reader.cancel()
      throw new Error('This edition is too large to import. Try another edition.')
    }
    chunks.push(value)
  }
}

async function fetchText(url: string, signal: AbortSignal, limit: number) {
  const blob = await fetchFile(url, signal, limit)
  return new TextDecoder('utf-8', { fatal: true }).decode(await blob.arrayBuffer())
}

async function getRecord(book: GutenbergBook, signal: AbortSignal) {
  const root = 'https://cdn.jsdelivr.net/gh/GITenberg/' + book.repo + '@master/'
  const xml = await fetchText(root + 'pg' + book.id + '.rdf', signal, 512_000)
  if (!xml) throw new Error('This edition is missing its rights record. Try another edition.')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const rights = doc.getElementsByTagNameNS('*', 'rights')[0]?.textContent?.trim()
  if (rights !== 'Public domain in the USA.' || doc.querySelector('parsererror')) {
    throw new Error('This edition has no confirmed US public-domain status. Try another edition.')
  }

  const files = Array.from(doc.getElementsByTagNameNS('*', 'file'), (file) =>
    file.getAttribute('rdf:about')?.split('/').pop()
  )
  const language = doc.getElementsByTagNameNS('*', 'language')[0]?.textContent?.trim() || 'und'
  // Use only expected names on the mirror, never arbitrary URLs in the record.
  const allowed = (suffixes: string[]) => suffixes.map((s) => book.id + s).filter((n) => files.includes(n))
  return { root, language, texts: allowed(['-0.txt', '.txt']), pdf: allowed(['-pdf.pdf', '.pdf'])[0] }
}

export async function discoverFormats(book: StoreBook, signal: AbortSignal): Promise<BookFormat[]> {
  if ('assets' in book) return Object.keys(book.assets) as BookFormat[]
  if (isStandardBook(book)) return ['epub']
  const record = await getRecord(book, signal)
  const formats: BookFormat[] = []
  if (record.texts.length) formats.push('epub')
  if (record.pdf) formats.push('pdf')
  return formats
}

async function nativeFile(url: string, format: BookFormat, signal: AbortSignal, integrity?: string) {
  const blob = await fetchFile(url, signal, 100 * 1024 * 1024, integrity)
  const header = await blob.slice(0, 5).text()
  const valid = format === 'pdf'
    ? header === '%PDF-' && (await blob.slice(-1024).text()).includes('%%EOF')
    : header.startsWith('PK\x03\x04')
  if (!valid) throw new Error('The downloaded file is incomplete or in the wrong format.')
  return blob
}

export async function downloadEdition(book: StoreBook, signal: AbortSignal, format: BookFormat = 'epub') {
  const type = format === 'pdf' ? 'application/pdf' : 'application/epub+zip'
  if (isStandardBook(book)) {
    if (format !== 'epub') throw new Error('Standard Ebooks offers EPUB editions only.')
    return downloadStandardEpub(book, signal)
  }
  if ('assets' in book) {
    const asset = book.assets[format]
    if (!asset) throw new Error('This edition is unavailable in that format.')
    const url = `https://raw.githubusercontent.com/${book.repo}/${book.revision}/${asset.path}`
    if (format === 'epub' && asset.path.endsWith('.md')) {
      const source = await fetchFile(url, signal, 5_000_000, asset.integrity)
      if (!source.size) throw new Error('Book source unavailable.')
      return makeTextEpub(book, await source.text(), 'en')
    }
    const blob = await nativeFile(url, format, signal, asset.integrity)
    return new File([blob], book.id + '.' + format, { type })
  }
  const { root, language, texts, pdf } = await getRecord(book, signal)
  if (format === 'pdf') {
    if (!pdf) throw new Error('No PDF is listed for this edition.')
    const blob = await nativeFile(root + pdf, format, signal)
    return new File([blob], 'gutenberg-' + book.id + '.pdf', { type })
  }
  for (const name of texts) {
    const text = await fetchText(root + name, signal, 5_000_000)
    if (/\*{3}\s*START OF (THIS|THE) PROJECT GUTENBERG/i.test(text) &&
        /\*{3}\s*END OF (THIS|THE) PROJECT GUTENBERG/i.test(text)) {
      return makeTextEpub(book, text, language)
    }
  }
  throw new Error(unavailable)
}

export function storeCoverUrl(book: StoreBook): string | undefined {
  if (isStandardBook(book)) {
    return `https://cdn.jsdelivr.net/gh/standardebooks/${book.repo}@${book.branch}/images/cover.jpg`
  }
  if ('assets' in book) return undefined
  if (/^\d+$/.test(book.id)) {
    return `https://www.gutenberg.org/cache/epub/${book.id}/pg${book.id}.cover.medium.jpg`
  }
  return undefined
}

/**
 * Fetches a CORS-enabled cover image for text-only Store EPUB imports (GITenberg).
 * Never rejects a book import if no cover is available.
 */
export async function fetchStoreCover(book: StoreBook, signal: AbortSignal): Promise<Blob | null> {
  if ('assets' in book || isStandardBook(book)) return null
  const root = `https://cdn.jsdelivr.net/gh/GITenberg/${book.repo}@master/`
  for (const name of ['cover.jpg', 'cover.png']) {
    if (signal.aborted) return null
    try {
      const response = await fetch(root + name, { signal, credentials: 'omit' })
      if (!response.ok) continue
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.startsWith('image/')) continue
      const blob = await response.blob()
      if (blob.size > 0 && blob.size <= 3 * 1024 * 1024) {
        return blob.type ? blob : new Blob([blob], { type: contentType.split(';')[0] })
      }
    } catch {
      if (signal.aborted) return null
    }
  }
  return null
}
