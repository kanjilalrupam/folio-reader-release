import { compressCoverToWebp } from './image'
import type { ParsedBookMetadata } from './epubParser'

function stripFileExtension(name: string): string {
  return name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim()
}

export async function parsePdfMetadata(file: File): Promise<ParsedBookMetadata> {
  const fallbackTitle = stripFileExtension(file.name) || 'Untitled PDF'
  try {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString()

    const arrayBuffer = await file.arrayBuffer()
    const loadingTask = pdfjs.getDocument({ data: arrayBuffer })
    const pdf = await loadingTask.promise

    let title = fallbackTitle
    let author = 'Unknown Author'
    try {
      const meta = await pdf.getMetadata()
      const info = meta.info as Record<string, unknown> | undefined
      if (typeof info?.Title === 'string' && info.Title.trim()) title = info.Title.trim()
      if (typeof info?.Author === 'string' && info.Author.trim()) author = info.Author.trim()
    } catch {
      // ignore metadata failures
    }

    // Render page 1 to a lightweight thumbnail
    let coverBlob: Blob | null = null
    try {
      const page = await pdf.getPage(1)
      const viewport = page.getViewport({ scale: 1 })
      const scale = Math.min(1.5, 420 / viewport.width)
      const scaled = page.getViewport({ scale })

      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(scaled.width))
      canvas.height = Math.max(1, Math.round(scaled.height))
      const ctx = canvas.getContext('2d')
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport: scaled }).promise
        const raw = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((out) => resolve(out), 'image/webp', 0.8)
        )
        if (raw) {
          coverBlob = (await compressCoverToWebp(raw)) ?? raw
        }
      }
      page.cleanup()
    } catch {
      // ignore thumbnail failures
    }

    await pdf.destroy()

    return {
      title: title.slice(0, 500),
      author: author.slice(0, 300),
      language: null,
      coverBlob,
    }
  } catch {
    return { title: fallbackTitle, author: 'Unknown Author', language: null, coverBlob: null }
  }
}
