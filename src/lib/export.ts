import type { AnnotationRecord, BookRecord } from '../types'

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function safeFileName(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'book'
}

export function exportAnnotationsMarkdown(book: BookRecord, annotations: AnnotationRecord[]): void {
  const lines: string[] = [
    `# ${book.title}`,
    `**Author:** ${book.author}`,
    `**Exported:** ${new Date().toLocaleDateString()}`,
    '',
    '---',
    '',
  ]

  const highlights = annotations.filter((a) => a.type === 'highlight')
  const bookmarks = annotations.filter((a) => a.type === 'bookmark')

  if (highlights.length > 0) {
    lines.push('## Highlights & Notes', '')
    for (const h of highlights) {
      const meta = [h.chapterTitle, h.page ? `Page ${h.page}` : null, h.color ? `Color: ${h.color}` : null]
        .filter(Boolean)
        .join(' · ')
      if (meta) lines.push(`> *${meta}*`)
      if (h.excerpt) lines.push(`> ${h.excerpt.replace(/\n/g, '\n> ')}`)
      if (h.note) lines.push('', `**Note:** ${h.note}`)
      lines.push('', '')
    }
  }

  if (bookmarks.length > 0) {
    lines.push('## Bookmarks', '')
    for (const b of bookmarks) {
      const loc = b.chapterTitle || (b.page ? `Page ${b.page}` : b.cfi.slice(0, 24))
      lines.push(`- **${loc}** — ${new Date(b.createdAt).toLocaleDateString()}`)
    }
    lines.push('')
  }

  if (annotations.length === 0) {
    lines.push('_No highlights or bookmarks yet._')
  }

  triggerDownload(`${safeFileName(book.title)}-notes.md`, lines.join('\n'), 'text/markdown;charset=utf-8')
}

export function exportAnnotationsJson(book: BookRecord, annotations: AnnotationRecord[]): void {
  const payload = {
    book: {
      id: book.id,
      title: book.title,
      author: book.author,
      format: book.format,
      progress: book.progress.fraction,
    },
    exportedAt: new Date().toISOString(),
    annotations: annotations.map((a) => ({
      type: a.type,
      color: a.color,
      chapterTitle: a.chapterTitle,
      page: a.page,
      cfi: a.cfi,
      excerpt: a.excerpt,
      note: a.note,
      createdAt: new Date(a.createdAt).toISOString(),
    })),
  }
  triggerDownload(
    `${safeFileName(book.title)}-notes.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  )
}
