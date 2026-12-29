// Open Library has no reliable nationality filter. Keep the author selection explicit.
export const indianAuthors = [
  'Amish Tripathi', 'Ankur Warikoo', 'Ashwin Sanghi', 'Banu Mushtaq',
  'Chetan Bhagat', 'Devdutt Pattanaik', 'Kiran Desai', 'Manu S. Pillai',
  'Ravinder Singh', 'Savi Sharma', 'Shashi Tharoor', 'Sudha Murty',
]

export interface Release {
  title: string
  author: string
  year: number
  category?: 'Fiction' | 'Nonfiction'
  languages?: string[]
  work?: string
}

export const recentPicks: Release[] = [
  { title: 'Heart Lamp', author: 'Banu Mushtaq', year: 2025, languages: ['en'], category: 'Fiction' },
  { title: '12 Years: My Messed-Up Love Story', author: 'Chetan Bhagat', year: 2025, languages: ['en'], category: 'Fiction' },
  { title: 'Build an Epic Career', author: 'Ankur Warikoo', year: 2025, languages: ['en'], category: 'Nonfiction' },
  { title: 'The Loneliness of Sonia and Sunny', author: 'Kiran Desai', year: 2025, languages: ['en'], category: 'Fiction' },
  { title: 'Gods, Guns and Missionaries', author: 'Manu S. Pillai', year: 2024, languages: ['en'], category: 'Nonfiction' },
  { title: 'A Wonderland of Words', author: 'Shashi Tharoor', year: 2024, languages: ['en'], category: 'Nonfiction' },
  { title: 'Make Epic Money', author: 'Ankur Warikoo', year: 2024, languages: ['en'], category: 'Nonfiction' },
]

export function releaseLink(book: Release) {
  const root = 'https://openlibrary.org'
  if (book.work && /^\/works\/OL\d+W$/.test(book.work)) return root + book.work
  return root + '/search?' + new URLSearchParams({ title: book.title, author: book.author })
}

export function matchesRelease(book: Pick<Release, 'title' | 'author' | 'category'>, term: string) {
  const query = term.trim().toLowerCase()
  if (query === 'fiction' || query === 'nonfiction') return book.category?.toLowerCase() === query
  const text = (book.author + ' ' + book.title).toLowerCase()
  return term.toLowerCase().trim().split(/\s+/).every((word) => text.includes(word))
}

interface Work {
  key?: string
  title?: string
  author_name?: string[]
  first_publish_year?: number
  language?: string[]
  subject?: string[]
}

export async function fetchRecentReleases(signal: AbortSignal): Promise<Release[]> {
  const year = new Date().getFullYear()
  const authors = indianAuthors.map((name) => 'author:"' + name + '"').join(' OR ')
  const params = new URLSearchParams({
    q: '(' + authors + ') AND first_publish_year:[' + (year - 2) + ' TO ' + year + ']',
    fields: 'key,title,author_name,first_publish_year,subject,language',
    sort: 'new',
    limit: '60',
  })
  const response = await fetch('https://openlibrary.org/search.json?' + params, {
    signal, credentials: 'omit',
  })
  if (!response.ok) throw new Error('Open Library unavailable')
  const { docs }: { docs: Work[] } = await response.json()
  const releases = recentPicks.map((book) => ({ ...book }))
  const seen = new Set<string>()
  for (const doc of docs) {
    const date = doc.first_publish_year
    const author = indianAuthors.find((name) => doc.author_name?.includes(name))
    if (!author || !doc.title || !date || !Number.isInteger(date) || date < year - 2 || date > year ||
        !doc.key || !/^\/works\/OL\d+W$/.test(doc.key)) continue
    if (seen.has(doc.key)) continue
    seen.add(doc.key)
    const title = doc.title.trim()
    const subjects = doc.subject?.map((s) => s.toLowerCase()) ?? []
    const category = subjects.some((s) => ['nonfiction', 'non-fiction', 'essays', 'memoir', 'biography'].includes(s))
      ? 'Nonfiction' : subjects.some((s) => ['fiction', 'novels', 'short stories'].includes(s))
        ? 'Fiction' : undefined
    const previous = releases.find((book) => book.author === author &&
      book.title.toLowerCase().split(':')[0] === title.toLowerCase().split(':')[0])
    const languages = doc.language?.filter((code) => /^[a-z]{2,3}$/.test(code))
    if (previous) {
      previous.work = doc.key
      if (languages?.length) previous.languages = languages
    } else releases.push({ author, title, year: date, category, languages, work: doc.key })
  }
  return releases.sort((a, b) => b.year - a.year)
}
