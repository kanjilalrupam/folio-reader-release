import JSZip from 'jszip'

export interface StandardBook {
  id: string
  source: 'standard'
  repo: string
  branch: string
  title: string
  author: string
  genre?: string
  license: string
}

const curatedStandard: [string, string, string, string][] = [
  ['mary-shelley_frankenstein', 'Frankenstein', 'Mary Shelley', 'Gothic'],
  ['f-scott-fitzgerald_the-great-gatsby', 'The Great Gatsby', 'F. Scott Fitzgerald', 'Classics'],
  ['fyodor-dostoevsky_crime-and-punishment_constance-garnett', 'Crime and Punishment', 'Fyodor Dostoevsky', 'Classics'],
  ['herman-melville_moby-dick', 'Moby-Dick', 'Herman Melville', 'Adventure'],
  ['jane-austen_pride-and-prejudice', 'Pride and Prejudice', 'Jane Austen', 'Romance'],
  ['bram-stoker_dracula', 'Dracula', 'Bram Stoker', 'Gothic'],
  ['h-g-wells_the-time-machine', 'The Time Machine', 'H. G. Wells', 'Sci-Fi'],
  ['oscar-wilde_the-picture-of-dorian-gray', 'The Picture of Dorian Gray', 'Oscar Wilde', 'Gothic'],
  ['arthur-conan-doyle_the-adventures-of-sherlock-holmes', 'The Adventures of Sherlock Holmes', 'Arthur Conan Doyle', 'Mystery'],
  ['lewis-carroll_alices-adventures-in-wonderland', 'Alice’s Adventures in Wonderland', 'Lewis Carroll', 'Fantasy'],
  ['emily-bronte_wuthering-heights', 'Wuthering Heights', 'Emily Brontë', 'Gothic'],
  ['marcus-aurelius_meditations_george-long', 'Meditations', 'Marcus Aurelius', 'Philosophy'],
]

export const standardFeatured: StandardBook[] = curatedStandard.map(([repo, title, author, genre]) => ({
  id: 'se:' + repo,
  source: 'standard',
  repo,
  branch: 'master',
  title,
  author,
  genre,
  license: 'US public domain · CC0 edition',
}))

export function standardEbookUrl(repo: string) {
  const parts = repo.split('_')
  if (parts.length < 2) return 'https://standardebooks.org/ebooks'
  const slug = parts.length === 2
    ? parts[0] + '/' + parts[1]
    : parts[0] + '/' + parts[1] + '/' + parts.slice(2).join('_')
  return 'https://standardebooks.org/ebooks/' + slug
}

interface StandardSearchItem {
  name: string
  description: string | null
  default_branch?: string
  owner: { login: string }
}

const repoPattern = /^[a-z0-9-]+_[a-z0-9-]+(?:_[a-z0-9-_]+)?$/
const descPrefix = /^Epub source for the Standard Ebooks edition of\s+/i

export function parseStandardRepo(item: StandardSearchItem): StandardBook[] {
  if (item.owner.login.toLowerCase() !== 'standardebooks') return []
  if (!repoPattern.test(item.name)) return []
  const raw = (item.description ?? '').trim()
  if (!descPrefix.test(raw)) return []

  const known = standardFeatured.find((book) => book.repo === item.name)
  if (known) return [known]

  const cleaned = raw
    .replace(descPrefix, '')
    .replace(/\.\s*Translated by[\s\S]*$/i, '')
    .trim()
  const parts = cleaned.split(/,\s+by\s+(?!.*,\s+by\s+)/i)
  const title = parts[0]?.trim() || item.name.split('_')[1]?.replace(/-/g, ' ') || item.name
  const author = parts[1]?.trim() || 'Unknown author'
  return [{
    id: 'se:' + item.name,
    source: 'standard',
    repo: item.name,
    branch: /^[a-zA-Z0-9._-]+$/.test(item.default_branch ?? '') ? item.default_branch! : 'master',
    title,
    author,
    license: 'US public domain · CC0 edition',
  }]
}

const pageSize = 12

export async function searchStandardEbooks(term: string, page: number, signal: AbortSignal) {
  const words = term.normalize().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ')
  if (!words) throw new Error('Enter a title or author to search.')
  const params = new URLSearchParams({
    q: 'org:standardebooks ' + words,
    per_page: String(pageSize),
    page: String(page),
  })
  const response = await fetch('https://api.github.com/search/repositories?' + params, { signal })
  if ([403, 429].includes(response.status)) {
    throw new Error('Standard Ebooks search is busy. Try again in a minute or browse featured editions.')
  }
  if (!response.ok) throw new Error('Standard Ebooks search is unavailable. Please try again.')
  const data: { items: StandardSearchItem[]; total_count: number } = await response.json()
  return {
    books: data.items.flatMap(parseStandardRepo),
    hasNext: page * pageSize < Math.min(1000, data.total_count),
  }
}

export function safeOpfHref(href: string) {
  if (!href || href.startsWith('/') || /[:\\?#]/.test(href)) return false
  return href.split('/').every((segment) => segment && segment !== '.' && segment !== '..')
}

async function fetchBounded(url: string, signal: AbortSignal, limit: number) {
  const response = await fetch(url, { signal, credentials: 'omit' })
  if (!response.ok || !response.body) throw new Error('Standard Ebooks download is unavailable. Try again later.')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > limit) {
      await reader.cancel()
      throw new Error('This edition is too large to package in the browser.')
    }
    chunks.push(value)
  }
  const merged = new Uint8Array(bytes)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  return merged
}

export function parseStandardManifest(xml: string): string[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) {
    throw new Error('This Standard Ebooks edition has an unreadable package manifest.')
  }
  const rights = doc.getElementsByTagNameNS('*', 'rights')[0]?.textContent?.toLowerCase() ?? ''
  if (!rights.includes('public domain')) {
    throw new Error('This edition has no confirmed US public-domain status.')
  }
  const hrefs: string[] = []
  const seen = new Set<string>()
  const items = Array.from(doc.getElementsByTagNameNS('*', 'item'))
  for (const item of items) {
    const href = item.getAttribute('href')?.trim() ?? ''
    if (!href || !safeOpfHref(href)) {
      throw new Error('This edition contains an unsupported asset path.')
    }
    if (!seen.has(href)) {
      seen.add(href)
      hrefs.push(href)
    }
  }
  if (!hrefs.length || hrefs.length > 400) {
    throw new Error('This edition exceeds supported packaging limits.')
  }
  return hrefs
}

export async function buildStandardEpubZip(
  opfXml: string,
  assets: Map<string, Uint8Array>,
  fileName: string,
) {
  const zip = new JSZip()
  const date = new Date('2000-01-01T00:00:00Z')
  const type = 'application/epub+zip'
  zip.file('mimetype', type, { compression: 'STORE', date })
  zip.file(
    'META-INF/container.xml',
    `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
  <rootfiles><rootfile full-path="epub/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
    { date, createFolders: false },
  )
  zip.file('epub/content.opf', opfXml, { date, createFolders: false })
  for (const [href, data] of assets) {
    zip.file('epub/' + href, data, { date, createFolders: false })
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
  return new File([blob], fileName, { type })
}

export async function downloadStandardEpub(book: StandardBook, signal: AbortSignal) {
  const root = `https://cdn.jsdelivr.net/gh/standardebooks/${book.repo}@${book.branch}/src/epub/`
  const opfBytes = await fetchBounded(root + 'content.opf', signal, 1_000_000)
  const opfXml = new TextDecoder('utf-8', { fatal: true }).decode(opfBytes)
  const hrefs = parseStandardManifest(opfXml)

  const maxTotalBytes = 25 * 1024 * 1024
  let totalBytes = opfBytes.length
  const assets = new Map<string, Uint8Array>()
  const queue = [...hrefs]

  async function worker() {
    while (!signal.aborted) {
      const href = queue.shift()
      if (!href) return
      const remaining = maxTotalBytes - totalBytes
      if (remaining <= 0) throw new Error('This edition is too large to package in the browser.')
      const bytes = await fetchBounded(root + href, signal, remaining)
      totalBytes += bytes.length
      if (totalBytes > maxTotalBytes) {
        throw new Error('This edition is too large to package in the browser.')
      }
      assets.set(href, bytes)
    }
  }

  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, () => worker()))
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  return buildStandardEpubZip(opfXml, assets, 'se-' + book.repo + '.epub')
}
