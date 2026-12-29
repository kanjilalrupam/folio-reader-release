import JSZip from 'jszip'
import type { StoreBook } from './bookStore'

// Treat all catalog metadata and book content as text, never as executable markup.
function escapeXml(value: string) {
  return value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function splitText(text: string) {
  const sections: { label: string; html: string }[] = []
  let section = { label: 'Opening', html: '' }
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n(?:[ \t]*\n)+/)) {
    const paragraph = escapeXml(block.trim())
    if (!paragraph) continue
    const chapter = paragraph.length < 120 && /^(chapter|book|part)\s+(\d+|[ivxlcdm]+)\b/i.test(paragraph)
    const license = /^\*{3}\s*END OF (THIS|THE) PROJECT GUTENBERG/i.test(paragraph)
    // Bound layout work for books without recognizable chapter headings.
    if (section.html && (chapter || license || section.html.length > 48_000)) {
      sections.push(section)
      const label = chapter ? paragraph.split('\n')[0]
        : license ? 'Project Gutenberg license' : 'Section ' + (sections.length + 1)
      section = { label, html: '' }
    }
    section.html += chapter ? '<h2>' + paragraph + '</h2>' : '<p>' + paragraph + '</p>'
  }
  if (section.html) sections.push(section)
  return sections
}

// Text-only editions of the two licensed learnbyexample Markdown books.
// Keep code fences separate so Python comments don't become chapter headings.
function technicalSections(text: string, source: string, author: string) {
  const sections = [{
    label: 'About this edition',
    html: `<p>By ${author}. Chapter Connect adapted the <a href="${source}">original Markdown</a> into a text-only EPUB without illustrations.</p>
      <p><a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>. Code examples retain their original MIT license.</p>`,
  }]
  for (const [i, part] of text.split(/^```[^\n]*$/m).entries()) {
    if (i % 2) {
      sections.at(-1)!.html += '<pre style="white-space:pre-wrap;overflow-wrap:anywhere">' + escapeXml(part) + '</pre>'
      continue
    }
    for (const line of part.split('\n')) {
      if (!line.trim() || line === '<br>') continue
      const heading = line.match(/^(#+) (.+)$/)
      const label = escapeXml(heading?.[2] ?? line)
      if (heading?.[1] === '#') sections.push({ label, html: '<h1>' + label + '</h1>' })
      else sections.at(-1)!.html += heading ? '<h2>' + label + '</h2>' : '<p>' + label + '</p>'
    }
  }
  return sections
}

export async function makeTextEpub(book: StoreBook, text: string, language: string) {
  const zip = new JSZip()
  // Stable ZIP entries let the library recognize repeat imports by content hash.
  const date = new Date('2000-01-01T00:00:00Z')
  const write = (name: string, content: string) =>
    zip.file(name, content, { date, createFolders: false })
  const type = 'application/epub+zip'
  zip.file('mimetype', type, { compression: 'STORE', date })
  write('META-INF/container.xml', `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
    <rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles>
  </container>`)

  const title = escapeXml(book.title)
  const author = escapeXml(book.author)
  const source = 'assets' in book
    ? `https://github.com/${book.repo}/blob/${book.revision}/${book.assets.epub?.path}`
    : `https://www.gutenberg.org/ebooks/${book.id}`
  const sections = 'assets' in book ? technicalSections(text, source, author) : splitText(text)
  const xhtml = (label: string, body: string) =>
    `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
      <head><title>${label}</title></head><body>${body}</body></html>`
  const manifest: string[] = []
  const spine: string[] = []
  const links: string[] = []
  sections.forEach(({ label, html }, i) => {
    const id = 's' + i
    write(id + '.xhtml', xhtml(label, html))
    manifest.push(`<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`)
    spine.push(`<itemref idref="${id}"/>`)
    links.push(`<li><a href="${id}.xhtml">${label}</a></li>`)
  })
  write('nav.xhtml', xhtml(title, `<nav epub:type="toc"><h1>${title}</h1><ol>${links.join('')}</ol></nav>`))
  write('book.opf', `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:identifier id="id">${source}</dc:identifier>
      <dc:title>${title}</dc:title><dc:creator>${author}</dc:creator>
      <dc:language>${escapeXml(language)}</dc:language>
      <meta property="dcterms:modified">${date.toISOString().replace('.000', '')}</meta>
    </metadata>
    <manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      ${manifest.join('')}
    </manifest><spine>${spine.join('')}</spine>
  </package>`)
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
  return new File([blob], ('assets' in book ? '' : 'gutenberg-') + book.id + '.epub', { type })
}
