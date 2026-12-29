import assert from 'node:assert/strict'
import test from 'node:test'
import JSZip from 'jszip'
import { fetchRecentReleases, matchesRelease, recentPicks, releaseLink } from '../src/lib/indianBooks.ts'
import { publisherBooks } from '../src/lib/publisherBooks.ts'
import { makeTextEpub } from '../src/lib/textEpub.ts'

test('recent picks include both fiction and nonfiction with external catalog links', () => {
  for (const category of ['fiction', 'nonfiction']) {
    const results = recentPicks.filter((item) => matchesRelease(item, category))
    assert.ok(results.length)
    assert.ok(results.every((item) => item.category.toLowerCase() === category))
  }
  for (const item of recentPicks) {
    const url = new URL(releaseLink(item))
    assert.equal(url.hostname, 'openlibrary.org')
    assert.equal(url.searchParams.get('author'), item.author)
  }
})

test('new releases match selected authors, deduplicate and reject older works or unsafe links', async (t) => {
  const year = new Date().getFullYear()
  const item = { title: 'New novel', author_name: ['Sudha Murty'], subject: ['Fiction'], first_publish_year: year, key: '/works/OL123W' }
  t.mock.method(globalThis, 'fetch', async (url) => {
    const params = new URL(url).searchParams
    assert.equal(params.get('sort'), 'new')
    assert.ok(params.get('q').includes('first_publish_year:[' + (year - 2) + ' TO ' + year + ']'))
    return Response.json({ docs: [
      item, item,
      { ...item, key: '/works/OL234W', first_publish_year: year - 4 },
      { ...item, key: '/works/OL345W', author_name: ['Not selected'] },
      { ...item, key: '//example.com/' },
    ] })
  })
  const results = await fetchRecentReleases(new AbortController().signal)
  assert.equal(results.length, recentPicks.length + 1)
  assert.equal(results[0].category, 'Fiction')
  assert.equal(releaseLink(results[0]), 'https://openlibrary.org/works/OL123W')
  assert.ok(recentPicks.every((book) => !book.work))
})

test('open Markdown editions keep code as text, preserve attribution and separate PDF samples', async () => {
  const books = publisherBooks.filter((item) => item.genre === 'Indian authors')
  assert.ok(books.length)
  for (const book of books) {
    assert.ok(book.pdfSample)
    assert.match(book.assets.pdf.path, /sample\.pdf$/)
    const file = await makeTextEpub(book, '# Introduction\n\n```python\n# comment\nprint("<hello>")\n```', 'en')
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const intro = await zip.file('s0.xhtml').async('string')
    assert.ok(intro.includes(book.author))
    assert.ok(intro.includes('CC BY-NC-SA 4.0'))
    assert.ok(intro.includes(book.repo))
    const content = await zip.file('s1.xhtml').async('string')
    assert.match(content, /# comment\nprint\("&lt;hello&gt;"\)/)
    assert.equal(zip.file('s2.xhtml'), null)
  }
})
