import assert from 'node:assert/strict'
import test from 'node:test'
import JSZip from 'jszip'
import { downloadEdition, editionKey, featured, knownFormats, searchStore } from '../src/lib/bookStore.ts'
import { makeTextEpub } from '../src/lib/textEpub.ts'

test('search stays in GITenberg and only returns numbered books from its catalog', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const params = new URL(url).searchParams
    assert.equal(params.get('q'), 'org:GITenberg Sherlock org other')
    assert.equal(params.get('page'), '2')
    const item = {
      owner: { login: 'GITenberg' },
      name: 'The-Return-of-Sherlock-Holmes_108',
      description: 'The Return of Sherlock Holmes by Doyle, Arthur Conan\n is a Project Gutenberg book, now on Github.',
    }
    return Response.json({
      total_count: 31,
      items: [item, { ...item, name: 'metadata' }, { ...item, owner: { login: 'other' } }],
    })
  })
  const result = await searchStore('Sherlock org:other', 2, new AbortController().signal)
  assert.equal(result.hasNext, true)
  assert.deepEqual(result.books, [{
    id: '108', repo: 'The-Return-of-Sherlock-Holmes_108',
    title: 'The Return of Sherlock Holmes', author: 'Doyle, Arthur Conan',
  }])
})

test('the catalog explains anonymous search rate limits', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }))
  const signal = new AbortController().signal
  await assert.rejects(searchStore('Unlisted', 1, signal), /Try again in a minute/)
  const fallback = await searchStore('Alice', 1, signal)
  assert.match(fallback.warning, /featured titles/)
  assert.ok(fallback.books.some((book) => book.title.includes('Alice')))
})

test('EPUB generation preserves the license and chapter order, escapes markup and deduplicates', async () => {
  const book = { ...featured[0], title: 'A & B', author: '<Author>' }
  const text = 'Opening\r\n\r\nChapter I\r\n\r\n<script>bad()</script>\n\n*** END OF THE PROJECT GUTENBERG EBOOK ***\n\nLicense terms'
  const first = await makeTextEpub(book, text, 'en')
  const second = await makeTextEpub(book, text, 'en')
  assert.equal(first.type, 'application/epub+zip')
  assert.deepEqual(await first.arrayBuffer(), await second.arrayBuffer())
  const zip = await JSZip.loadAsync(await first.arrayBuffer())
  const read = (path) => zip.file(path).async('string')
  assert.equal(await read('mimetype'), first.type)
  assert.match(await read('META-INF/container.xml'), /full-path="book.opf"/)
  assert.match(await read('book.opf'), /A &amp; B.*&lt;Author&gt;/)
  assert.match(await read('nav.xhtml'), /Opening.*Chapter I.*Project Gutenberg license/)
  assert.match(await read('s1.xhtml'), /&lt;script&gt;bad\(\)&lt;\/script&gt;/)
  assert.match(await read('s2.xhtml'), /License terms/)
})

test('featured format keys are unique and keep previously saved EPUBs accessible', () => {
  const keys = new Set()
  for (const book of featured) {
    const formats = knownFormats(book)
    assert.ok(formats.length > 0)
    for (const kind of formats) {
      const key = editionKey(book, kind)
      if (kind === 'epub') assert.equal(key, book.id)
      assert.ok(!keys.has(key))
      keys.add(key)
    }
  }
  assert.deepEqual(knownFormats(featured.find((item) => item.id === '1342')), ['epub', 'pdf'])
  assert.deepEqual(knownFormats(featured.find((item) => item.id === 'python-it')), ['pdf'])
})

test('publisher searches and downloads use the requested file and pinned integrity', async (t) => {
  const signal = new AbortController().signal
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.startsWith('https://api.github.com/')) return Response.json({ total_count: 0, items: [] })
    assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/AllenDowney\/ThinkDSP\/[a-f0-9]{40}\/book\/thinkdsp\.(pdf|epub)$/)
    assert.match(options.integrity, /^sha256-[A-Za-z0-9+/]{43}=$/)
    assert.equal(options.signal, signal)
    return new Response(url.endsWith('pdf') ? '%PDF-1.7\n%%EOF' : 'PK\x03\x04')
  })
  const { books } = await searchStore('think dsp', 1, signal)
  assert.equal(books.length, 1)
  assert.deepEqual(knownFormats(books[0]), ['epub', 'pdf'])
  assert.equal((await downloadEdition(books[0], signal, 'pdf')).type, 'application/pdf')
  assert.equal((await downloadEdition(books[0], signal, 'epub')).type, 'application/epub+zip')
})

test('unsupported formats, HTML and truncated PDFs never reach the library', async (t) => {
  const signal = new AbortController().signal
  const book = featured.find((item) => item.id === 'python-it')
  const responses = ['<html>unavailable</html>', '%PDF-1.7 truncated']
  t.mock.method(globalThis, 'fetch', async () => new Response(responses.shift()))
  await assert.rejects(downloadEdition(book, signal, 'epub'), /unavailable/)
  for (let i = 0; i < 2; i++) {
    await assert.rejects(downloadEdition(book, signal, 'pdf'), /incomplete or in the wrong format/)
  }
})
