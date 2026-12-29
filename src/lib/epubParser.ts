import JSZip from 'jszip'
import { compressCoverToWebp } from './image'

export interface ParsedBookMetadata {
  title: string
  author: string
  language: string | null
  coverBlob: Blob | null
}

function resolveRelativePath(baseDir: string, relPath: string): string {
  const cleanRel = decodeURIComponent(relPath).replace(/^\//, '')
  const stack = baseDir ? baseDir.split('/').filter(Boolean) : []
  for (const part of cleanRel.split('/')) {
    if (part === '..') stack.pop()
    else if (part && part !== '.') stack.push(part)
  }
  return stack.join('/')
}

function stripFileExtension(name: string): string {
  return name.replace(/\.(epub|pdf)$/i, '').replace(/[_-]+/g, ' ').trim()
}

export async function parseEpubMetadata(file: File): Promise<ParsedBookMetadata> {
  const fallbackTitle = stripFileExtension(file.name) || 'Untitled Book'
  try {
    const zip = await JSZip.loadAsync(file)
    const containerXml = await zip.file('META-INF/container.xml')?.async('string')
    if (!containerXml) {
      return { title: fallbackTitle, author: 'Unknown Author', language: null, coverBlob: null }
    }

    const parser = new DOMParser()
    const containerDoc = parser.parseFromString(containerXml, 'application/xml')
    const rootfilePath = containerDoc.querySelector('rootfile')?.getAttribute('full-path')
    if (!rootfilePath) {
      return { title: fallbackTitle, author: 'Unknown Author', language: null, coverBlob: null }
    }

    const opfXml = await zip.file(rootfilePath)?.async('string')
    if (!opfXml) {
      return { title: fallbackTitle, author: 'Unknown Author', language: null, coverBlob: null }
    }

    const opfDoc = parser.parseFromString(opfXml, 'application/xml')
    const opfDir = rootfilePath.includes('/') ? rootfilePath.slice(0, rootfilePath.lastIndexOf('/')) : ''

    const titleEl =
      opfDoc.getElementsByTagName('dc:title')[0] || opfDoc.getElementsByTagName('title')[0]
    const creatorEls = Array.from(
      opfDoc.getElementsByTagName('dc:creator').length
        ? opfDoc.getElementsByTagName('dc:creator')
        : opfDoc.getElementsByTagName('creator')
    )
    const langEl =
      opfDoc.getElementsByTagName('dc:language')[0] || opfDoc.getElementsByTagName('language')[0]

    const title = titleEl?.textContent?.trim() || fallbackTitle
    const author =
      creatorEls
        .map((el) => el.textContent?.trim())
        .filter(Boolean)
        .join(', ') || 'Unknown Author'
    const language = langEl?.textContent?.trim() || null

    // Find cover image (EPUB 3 properties="cover-image" first, then EPUB 2 meta[name="cover"]).
    const manifestItems = Array.from(opfDoc.getElementsByTagName('item'))
    let coverItem: Element | undefined

    coverItem = manifestItems.find((item) =>
      (item.getAttribute('properties') || '').split(/\s+/).includes('cover-image')
    )

    if (!coverItem) {
      const metaEls = Array.from(opfDoc.getElementsByTagName('meta'))
      const coverMeta = metaEls.find((m) => m.getAttribute('name') === 'cover')
      const coverId = coverMeta?.getAttribute('content')
      if (coverId) {
        coverItem = manifestItems.find((item) => item.getAttribute('id') === coverId)
      }
    }

    if (!coverItem) {
      coverItem = manifestItems.find((item) => {
        const id = (item.getAttribute('id') || '').toLowerCase()
        const media = (item.getAttribute('media-type') || '').toLowerCase()
        return media.startsWith('image/') && id.includes('cover')
      })
    }

    const coverHref = coverItem?.getAttribute('href') ?? null
    const declaredType = (coverItem?.getAttribute('media-type') || '').trim().toLowerCase()

    let coverBlob: Blob | null = null
    if (coverHref) {
      const fullCoverPath = resolveRelativePath(opfDir, coverHref)
      const zipEntry = zip.file(fullCoverPath)
      if (zipEntry) {
        const raw = await zipEntry.async('blob')
        const inferredType =
          declaredType ||
          (fullCoverPath.toLowerCase().endsWith('.svg')
            ? 'image/svg+xml'
            : fullCoverPath.toLowerCase().endsWith('.png')
              ? 'image/png'
              : fullCoverPath.toLowerCase().endsWith('.webp')
                ? 'image/webp'
                : 'image/jpeg')
        const typedRaw = raw.type ? raw : new Blob([raw], { type: inferredType })
        const webp = await compressCoverToWebp(typedRaw)
        // Only fall back to the raw blob for raster formats; untyped/SVG blobs fail in Storage uploads.
        coverBlob = webp ?? (inferredType === 'image/svg+xml' ? null : typedRaw)
      }
    }

    return {
      title: title.slice(0, 500),
      author: author.slice(0, 300),
      language: language ? language.slice(0, 32) : null,
      coverBlob,
    }
  } catch {
    return { title: fallbackTitle, author: 'Unknown Author', language: null, coverBlob: null }
  }
}
