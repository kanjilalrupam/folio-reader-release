import type { BookFormat } from '../types'

// Use immutable, reviewed releases. Each checksum covers the original publisher file.
interface Asset {
  path: string
  integrity: string
}

export interface PublisherBook {
  id: string
  title: string
  author: string
  genre: string
  publisher: string
  pdfSample?: boolean
  license: string
  repo: string
  revision: string
  assets: Partial<Record<BookFormat, Asset>>
}

export const publisherBooks: PublisherBook[] = [
  {
    id: 'python-projects',
    title: 'Practice Python Projects (2025 edition)',
    author: 'Sundeep Agarwal',
    genre: 'Indian authors',
    publisher: 'learnbyexample',
    license: 'CC BY-NC-SA 4.0',
    repo: 'learnbyexample/practice_python_projects',
    revision: '4af9cfea85408ad9011d45c8edf48ec43fc8d41b',
    pdfSample: true,
    assets: {
      epub: { path: 'practice_python_projects.md', integrity: 'sha256-VQshEsqTMx3m329RalFDf2LbiTAPculjPQ3JFlXFjvM=' },
      pdf: { path: 'sample_chapters/practice_python_projects_sample.pdf', integrity: 'sha256-y4vAprkI74Y1fISeMGM4TY2VbvMzOoK7Rgy1h4vdMIA=' },
    },
  },
  {
    id: 'python-regex',
    title: 'Understanding Python re(gex)? (2025 edition)',
    author: 'Sundeep Agarwal',
    genre: 'Indian authors',
    publisher: 'learnbyexample',
    license: 'CC BY-NC-SA 4.0',
    repo: 'learnbyexample/py_regular_expressions',
    revision: 'b2c5735f5ba4e07b55cc455945474581e8d78858',
    pdfSample: true,
    assets: {
      epub: { path: 'py_regex.md', integrity: 'sha256-V/7TfiAd405aSB+fYF6S2k/WY938vgmI+WqENHgQZD8=' },
      pdf: { path: 'sample_chapters/py_regex_sample.pdf', integrity: 'sha256-QBhzsF+lRd5lHWOBjPHg7luJik62ENSyXoaHbdbR1mg=' },
    },
  },
  {
    id: 'think-dsp',
    title: 'Think DSP',
    author: 'Allen B. Downey',
    genre: 'Computing',
    publisher: 'Green Tea Press',
    license: 'CC BY-NC-SA 4.0',
    repo: 'AllenDowney/ThinkDSP',
    revision: '51912164ef9b7390c31a567b4bc98ea346cde3ae',
    assets: {
      epub: { path: 'book/thinkdsp.epub', integrity: 'sha256-EJLNm2l+IFI2q1oLnhKUBP3Nor/U6jcwlpoMXWXKppY=' },
      pdf: { path: 'book/thinkdsp.pdf', integrity: 'sha256-234BmR+D9m2Ok679U77UryNbdDnlNs2TfmV9+J43r+w=' },
    },
  },
  {
    id: 'alice-illustrated',
    title: 'Alice’s Adventures in Wonderland (Illustrated)',
    author: 'Lewis Carroll',
    genre: 'Fantasy',
    publisher: 'FuturePress',
    license: 'US public domain',
    repo: 'futurepress/epub.js',
    revision: 'eee359d0790002115a1156a9833c54f4bcd44c1d',
    assets: {
      epub: { path: 'test/fixtures/alice.epub', integrity: 'sha256-3uypKzcF96I9rZLy1Z03NpRQpDNteTGqWijVZB9fTzw=' },
    },
  },
  {
    id: 'python-it',
    title: 'Pensare in Python (Italian)',
    author: 'Allen Downey',
    genre: 'Computing',
    publisher: 'Green Tea Press',
    license: 'CC BY-NC 3.0',
    repo: 'AllenDowney/ThinkPythonItalian',
    revision: '79a514401f58617e7671e1204f95d74a8f086431',
    assets: {
      pdf: { path: '2.0/thinkpython_italian.pdf', integrity: 'sha256-eJgE8VupFSqDYjrY2BDMYHqZiTKnzhuD5c8RXkKXLDs=' },
    },
  },
  {
    id: 'semaphores',
    title: 'The Little Book of Semaphores',
    author: 'Allen B. Downey',
    genre: 'Computing',
    publisher: 'Green Tea Press',
    license: 'CC BY-NC-SA 4.0',
    repo: 'AllenDowney/LittleBookOfSemaphores',
    revision: 'd3bbeed584e6a095611e82ace85aef9a51f887d6',
    assets: {
      epub: { path: 'epub/TheLittleBookOfSemaphores.epub', integrity: 'sha256-MBU31gPaB5YK+y5UqJDP7Z9TviJDENm+rccXBWcmpF4=' },
    },
  },
]
