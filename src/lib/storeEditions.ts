import type { StoreBook } from './bookStore'
import type { OpenLibraryResult } from './openLibrary'

export type CatalogLink = OpenLibraryResult & { site?: string }
export type CatalogEdition = StoreBook | CatalogLink
export const catalogId = (edition: CatalogEdition) => 'key' in edition ? edition.key : edition.id

function normalized(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[’'`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
}

export function groupEditions(editions: CatalogEdition[]) {
  const works = new Map<string, CatalogEdition[]>()
  const seen = new Set<string>()
  for (const edition of editions) {
    const id = catalogId(edition)
    if (seen.has(id)) continue
    seen.add(id)
    const key = edition.author === 'Unknown author' ? id : JSON.stringify([normalized(edition.title), normalized(edition.author)])
    const group = works.get(key)
    if (group) group.push(edition)
    else works.set(key, [edition])
  }
  return Array.from(works, ([key, editions]) => ({ key, editions }))
}
