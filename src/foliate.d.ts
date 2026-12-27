declare module 'foliate-js/view.js' {
  export const makeBook: (file: File | Blob | string) => Promise<unknown>
  export class View extends HTMLElement {}
}

declare module 'foliate-js/overlayer.js' {
  export class Overlayer {
    static highlight: unknown
    static underline: unknown
    static outline: unknown
    static squiggly: unknown
  }
}

interface FoliateRelocateDetail {
  reason?: string
  fraction: number
  cfi?: string
  index?: number
  tocItem?: { label?: string; href?: string }
  pageItem?: { label?: string }
  section?: { current: number; total: number }
  location?: { current?: number; next?: number; total?: number }
  range?: Range
}

interface FoliateViewElement extends HTMLElement {
  book: {
    metadata?: {
      title?: string | Record<string, string>
      author?: string | { name?: string } | Array<string | { name?: string }>
      language?: string | string[]
    }
    toc?: Array<{ label: string; href: string; subitems?: unknown[] }>
    sections?: unknown[]
    dir?: string
  } | null
  renderer?: HTMLElement & {
    readonly page?: number
    readonly pages?: number
    readonly scrolled?: boolean
    readonly start?: number
    readonly size?: number
    readonly viewSize?: number
    setStyles?: (styles: string | string[]) => void
    goTo?: (target: unknown) => Promise<void>
    prev?: () => Promise<void>
    next?: () => Promise<void>
    getContents?: () => Array<{ doc?: Document; index?: number; overlayer?: unknown }>
  }
  lastLocation?: FoliateRelocateDetail
  open: (bookOrFile: File | Blob | string | unknown) => Promise<void>
  close?: () => void
  init: (opts?: { lastLocation?: string; showTextStart?: boolean }) => Promise<void>
  goTo: (target: string | number | { fraction: number }) => Promise<unknown>
  goToFraction: (fraction: number) => Promise<void>
  prev: (distance?: number) => Promise<void>
  next: (distance?: number) => Promise<void>
  getCFI: (index: number, range: Range) => string
  resolveCFI: (cfi: string) => { index: number; anchor: (doc: Document) => Range | null } | null
  addAnnotation: (annotation: { value: string; color?: string; note?: string }, remove?: boolean) => Promise<unknown>
  deleteAnnotation: (annotation: { value: string }) => Promise<unknown>
  showAnnotation: (annotation: { value: string }) => Promise<void>
  deselect: () => void
}

interface HTMLElementTagNameMap {
  'foliate-view': FoliateViewElement
}
