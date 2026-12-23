export type BookFormat = 'epub' | 'pdf'
export type BookStatus = 'unread' | 'reading' | 'finished'
export type BookVisibility = 'shared' | 'private'
export type StorageProvider = 'supabase' | 'gdrive'
export type UploadStatus = 'uploading' | 'ready' | 'failed'
export type ReaderTheme = 'light' | 'sepia' | 'dark' | 'oled'
export type FontFamilyOption = 'publisher' | 'serif' | 'sans' | 'dyslexic'
export type FlowMode = 'paginated' | 'scrolled'
export type SpreadMode = 'auto' | 'single' | 'double'
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink'
export type AnnotationType = 'highlight' | 'bookmark'

export interface UserPreferences {
  theme: ReaderTheme
  fontFamily: FontFamilyOption
  fontSize: number
  lineHeight: number
  marginHorizontal: number
  flowMode: FlowMode
  spreadMode: SpreadMode
  pageFlip: boolean
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'sepia',
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.65,
  marginHorizontal: 32,
  flowMode: 'paginated',
  spreadMode: 'auto',
  pageFlip: true,
}

export interface BookProgress {
  cfi: string | null
  page: number | null
  fraction: number
  chapterTitle: string | null
  updatedAt: number // epoch ms
  deviceId: string
}

export interface BookRecord {
  id: string
  title: string
  author: string
  format: BookFormat
  language: string | null
  sha256: string
  fileSizeBytes: number
  storagePath: string | null
  storageProvider?: StorageProvider
  coverPath: string | null
  uploadStatus: UploadStatus
  uploadedBy: string
  visibility: BookVisibility
  /** True when the current user has added/opened this book in their personal library */
  inMyLibrary?: boolean
  status: BookStatus
  progress: BookProgress
  collectionIds: string[]
  addedAt: number
  lastOpenedAt: number | null
  updatedAt: number
  /** Client-only derived state */
  cachedLocally?: boolean
  coverUrl?: string | null
}

export interface HistoryEntry {
  id: string
  bookId: string
  bookTitle: string
  bookAuthor: string
  coverPath: string | null
  coverUrl?: string | null
  deviceId: string
  deviceLabel: string
  chapterTitle: string | null
  fraction: number
  durationSeconds: number
  openedAt: number
  lastActiveAt: number
}

export interface AnnotationRecord {
  id: string
  bookId: string
  type: AnnotationType
  color: HighlightColor | null
  cfi: string
  page: number | null
  excerpt: string
  note: string
  chapterTitle: string | null
  createdAt: number
  updatedAt: number
}

export interface UploadTask {
  id: string
  fileName: string
  progress: number // 0..100
  status: 'parsing' | 'uploading' | 'done' | 'duplicate' | 'error'
  error?: string
}

export interface ToastMessage {
  id: string
  text: string
  type?: 'info' | 'success' | 'warning' | 'error'
  action?: { label: string; onClick: () => void }
}

export interface AppUser {
  uid: string
  displayName: string
  email: string
  photoURL: string | null
  emailVerified: boolean
  provider: 'google' | 'password' | 'guest'
  isGuest: boolean
}

export interface ThemePalette {
  name: string
  bg: string
  fg: string
  muted: string
  chromeBg: string
  border: string
  accent: string
}

export const READER_THEMES: Record<ReaderTheme, ThemePalette> = {
  light: {
    name: 'Light',
    bg: '#ffffff',
    fg: '#1f1d1a',
    muted: '#6b655d',
    chromeBg: 'rgba(255,255,255,0.92)',
    border: '#e7e2da',
    accent: '#b45309',
  },
  sepia: {
    name: 'Sepia',
    bg: '#f6efe2',
    fg: '#33291e',
    muted: '#73614d',
    chromeBg: 'rgba(246,239,226,0.94)',
    border: '#dfd2bc',
    accent: '#9a4d09',
  },
  dark: {
    name: 'Dark',
    bg: '#1c1b18',
    fg: '#e6dfd3',
    muted: '#9b9284',
    chromeBg: 'rgba(28,27,24,0.94)',
    border: '#322f2a',
    accent: '#f59e0b',
  },
  oled: {
    name: 'OLED',
    bg: '#000000',
    fg: '#d8d4cc',
    muted: '#858078',
    chromeBg: 'rgba(8,8,8,0.94)',
    border: '#242424',
    accent: '#f59e0b',
  },
}

export const HIGHLIGHT_COLORS: Record<HighlightColor, { label: string; hex: string; soft: string }> = {
  yellow: { label: 'Yellow', hex: '#eab308', soft: 'rgba(250, 204, 21, 0.35)' },
  green: { label: 'Green', hex: '#22c55e', soft: 'rgba(74, 222, 128, 0.32)' },
  blue: { label: 'Blue', hex: '#3b82f6', soft: 'rgba(96, 165, 250, 0.32)' },
  pink: { label: 'Pink', hex: '#ec4899', soft: 'rgba(244, 114, 182, 0.32)' },
}
