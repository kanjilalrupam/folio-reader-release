import assert from 'node:assert/strict'
import test from 'node:test'
import JSZip from 'jszip'
import { editionKey, featured, fetchStoreCover, knownFormats, storeCoverUrl } from '../src/lib/bookStore.ts'
import { searchOpenLibrary } from '../src/lib/openLibrary.ts'
import {
  buildStandardEpubZip,
  parseStandardRepo,
  safeOpfHref,
  standardEbookUrl,
  standardFeatured,
} from '../src/lib/standardEbooks.ts'
import { sourceLink, storeSources } from '../src/lib/storeSources.ts'

test('source directory includes all requested free ebook sources with valid HTTPS URLs', () => {
  const names = storeSources.map((s) => s.name)
  assert.deepEqual(names, [
    'Project Gutenberg',
    'Standard Ebooks',
    'Open Library',
    'Manybooks',
    'BDeBooks',
  ])
  for (const source of storeSources) {
    assert.equal(new URL(source.url).protocol, 'https:')
    assert.ok(source.description.length > 20)
  }
  const bdebooks = storeSources.find((s) => s.id === 'bdebooks')
  assert.equal(bdebooks.url, 'https://bdebooks.com/en/ebooks/')
  assert.equal(sourceLink(bdebooks, 'gatsby'), 'https://bdebooks.com/en/ebooks/')
  const manybooks = storeSources.find((s) => s.id === 'manybooks')
  assert.match(sourceLink(manybooks, 'pride and prejudice'), /^https:\/\/manybooks\.net\/search-book\?search=/)
})

test('Standard Ebooks parsing, canonical URLs, and edition keys avoid collisions', () => {
  assert.equal(
    standardEbookUrl('jane-austen_pride-and-prejudice'),
    'https://standardebooks.org/ebooks/jane-austen/pride-and-prejudice',
  )
  assert.equal(
    standardEbookUrl('leo-tolstoy_war-and-peace_louise-maude_aylmer-maude'),
    'https://standardebooks.org/ebooks/leo-tolstoy/war-and-peace/louise-maude_aylmer-maude',
  )

  const parsed = parseStandardRepo({
    owner: { login: 'standardebooks' },
    name: 'charles-dickens_a-tale-of-two-cities',
    default_branch: 'master',
    description: 'Epub source for the Standard Ebooks edition of A Tale of Two Cities, by Charles Dickens',
  })
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].id, 'se:charles-dickens_a-tale-of-two-cities')
  assert.equal(parsed[0].title, 'A Tale of Two Cities')
  assert.equal(parsed[0].author, 'Charles Dickens')
  assert.deepEqual(knownFormats(parsed[0]), ['epub'])
  assert.equal(editionKey(parsed[0], 'epub'), parsed[0].id)

  assert.deepEqual(parseStandardRepo({
    owner: { login: 'standardebooks' },
    name: 'web',
    description: 'The source code for the Standard Ebooks website.',
  }), [])
  assert.deepEqual(parseStandardRepo({
    owner: { login: 'other' },
    name: 'jane-austen_pride-and-prejudice',
    description: 'Epub source for the Standard Ebooks edition of Pride and Prejudice, by Jane Austen',
  }), [])

  const keys = new Set(standardFeatured.map((book) => editionKey(book, 'epub')))
  assert.equal(keys.size, standardFeatured.length)
})

test('Standard Ebooks manifest path validation and EPUB3 zip packaging are safe and deterministic', async () => {
  assert.equal(safeOpfHref('text/chapter-1.xhtml'), true)
  assert.equal(safeOpfHref('images/cover.svg'), true)
  assert.equal(safeOpfHref('../secret.txt'), false)
  assert.equal(safeOpfHref('/etc/passwd'), false)
  assert.equal(safeOpfHref('https://evil.example/a.xhtml'), false)
  assert.equal(safeOpfHref('text\\chapter.xhtml'), false)

  const opf = '<package xmlns="http://www.idpf.org/2007/opf" version="3.0"></package>'
  const assets = new Map([
    ['toc.xhtml', new TextEncoder().encode('<html/>')],
    ['text/chapter-1.xhtml', new TextEncoder().encode('<html/>')],
  ])
  const first = await buildStandardEpubZip(opf, assets, 'se-test.epub')
  const second = await buildStandardEpubZip(opf, assets, 'se-test.epub')
  assert.equal(first.type, 'application/epub+zip')
  assert.deepEqual(await first.arrayBuffer(), await second.arrayBuffer())

  const zip = await JSZip.loadAsync(await first.arrayBuffer())
  assert.equal(await zip.file('mimetype').async('string'), 'application/epub+zip')
  assert.match(await zip.file('META-INF/container.xml').async('string'), /full-path="epub\/content\.opf"/)
  assert.equal(await zip.file('epub/content.opf').async('string'), opf)
  assert.ok(zip.file('epub/toc.xhtml'))
  assert.ok(zip.file('epub/text/chapter-1.xhtml'))
})

test('Open Library search maps access levels, validates work keys, and deduplicates results', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const parsed = new URL(url)
    assert.equal(parsed.origin, 'https://openlibrary.org')
    assert.equal(parsed.pathname, '/search.json')
    assert.equal(parsed.searchParams.get('q'), 'frankenstein')
    return Response.json({
      numFound: 42,
      docs: [
        {
          key: '/works/OL450063W',
          title: 'Frankenstein',
          author_name: ['Mary Shelley'],
          first_publish_year: 1818,
          ebook_access: 'public',
          cover_i: 12345,
        },
        {
          key: '/works/OL450063W',
          title: 'Duplicate Frankenstein',
        },
        {
          key: '/works/OL999999W',
          title: 'Modern Retelling',
          author_name: ['Author A', 'Author B', 'Author C'],
          ebook_access: 'borrowable',
        },
        {
          key: '//evil.example/work',
          title: 'Unsafe key',
        },
      ],
    })
  })

  const result = await searchOpenLibrary('frankenstein', 1, new AbortController().signal)
  assert.equal(result.hasNext, true)
  assert.equal(result.books.length, 2)
  assert.equal(result.books[0].access, 'public')
  assert.equal(result.books[0].coverUrl, 'https://covers.openlibrary.org/b/id/12345-M.jpg')
  assert.equal(result.books[0].url, 'https://openlibrary.org/works/OL450063W')
  assert.equal(result.books[1].access, 'borrowable')
  assert.equal(result.books[1].author, 'Author A, Author B')
})

test('storeCoverUrl and fetchStoreCover resolve real covers and gracefully handle missing files', async (t) => {
  const seBook = standardFeatured[0]
  assert.equal(
    storeCoverUrl(seBook),
    `https://cdn.jsdelivr.net/gh/standardebooks/${seBook.repo}@master/images/cover.jpg`,
  )
  const pgBook = featured.find((b) => b.id === '11')
  assert.equal(
    storeCoverUrl(pgBook),
    'https://www.gutenberg.org/cache/epub/11/pg11.cover.medium.jpg',
  )
  const pubBook = featured.find((b) => 'assets' in b)
  assert.equal(storeCoverUrl(pubBook), undefined)

  const seen = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    seen.push(url)
    if (url.endsWith('cover.jpg')) return new Response(null, { status: 404 })
    return new Response(new Uint8Array([137, 80, 78, 71]), {
      status: 200,
      headers: { 'content-type': 'image/png' },
    })
  })
  const blob = await fetchStoreCover(pgBook, new AbortController().signal)
  assert.equal(seen.length, 2)
  assert.match(seen[0], /cdn\.jsdelivr\.net\/gh\/GITenberg\/.*\/cover\.jpg$/)
  assert.match(seen[1], /cdn\.jsdelivr\.net\/gh\/GITenberg\/.*\/cover\.png$/)
  assert.equal(blob.type, 'image/png')
  assert.equal(await fetchStoreCover(seBook, new AbortController().signal), null)
})

test('work groups preserve source editions, library listings and distinct authors across scripts', async () => {
  const { groupEditions, catalogId } = await import('../src/lib/storeEditions.ts')
  const gutenberg = featured.find(book => book.id === '1342')
  const standard = standardFeatured.find(book => book.title === gutenberg.title)
  const listing = { key: '/works/OL66554W', title: gutenberg.title.toUpperCase(), author: gutenberg.author }
  const groups = groupEditions([
    standard, gutenberg, listing, gutenberg,
    { ...gutenberg, id: '2', author: 'Another author' },
    { ...gutenberg, id: '3', title: 'गोदान', author: 'प्रेमचंद' },
    { ...gutenberg, id: '4', title: 'गबन', author: 'प्रेमचंद' },
  ])
  assert.equal(groups.length, 4)
  assert.deepEqual(groups[0].editions.map(catalogId), [standard.id, '1342', listing.key])
})
