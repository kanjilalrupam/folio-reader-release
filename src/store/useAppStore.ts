import { create } from 'zustand'
import {
  DEFAULT_PREFERENCES,
  type AppUser,
  type BookRecord,
  type HistoryEntry,
  type ToastMessage,
  type UploadTask,
  type UserPreferences,
} from '../types'

export type ActiveTab = 'library' | 'store' | 'history'

interface AppState {
  user: AppUser | null
  authReady: boolean
  activeTab: ActiveTab
  books: BookRecord[]
  booksLoading: boolean
  history: HistoryEntry[]
  activeBook: BookRecord | null
  preferences: UserPreferences
  uploadTasks: UploadTask[]
  toasts: ToastMessage[]
  isOnline: boolean
  pendingSyncCount: number
  isSyncing: boolean
  authModalOpen: boolean
  settingsModalOpen: boolean

  setUser: (user: AppUser | null) => void
  setAuthReady: (ready: boolean) => void
  setActiveTab: (tab: ActiveTab) => void
  setBooks: (books: BookRecord[]) => void
  setBooksLoading: (loading: boolean) => void
  setHistory: (history: HistoryEntry[]) => void
  setActiveBook: (book: BookRecord | null) => void
  setPreferences: (prefs: UserPreferences) => void
  updatePreference: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void
  upsertUploadTask: (task: UploadTask) => void
  removeUploadTask: (id: string) => void
  addToast: (toast: Omit<ToastMessage, 'id'>) => string
  dismissToast: (id: string) => void
  setOnline: (online: boolean) => void
  setPendingSyncCount: (count: number) => void
  setIsSyncing: (syncing: boolean) => void
  setAuthModalOpen: (open: boolean) => void
  setSettingsModalOpen: (open: boolean) => void
}

export const GUEST_USER: AppUser = {
  uid: 'local-guest',
  displayName: 'Local Guest',
  email: '',
  photoURL: null,
  emailVerified: false,
  provider: 'guest',
  isGuest: true,
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  authReady: false,
  activeTab: 'library',
  books: [],
  booksLoading: true,
  history: [],
  activeBook: null,
  preferences: DEFAULT_PREFERENCES,
  uploadTasks: [],
  toasts: [],
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  pendingSyncCount: 0,
  isSyncing: false,
  authModalOpen: false,
  settingsModalOpen: false,

  setUser: (user) => set({ user }),
  setAuthReady: (authReady) => set({ authReady }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setBooks: (books) =>
    set((state) => {
      const updatedActive = state.activeBook
        ? books.find((b) => b.id === state.activeBook?.id) ?? state.activeBook
        : null
      return { books, activeBook: updatedActive }
    }),
  setBooksLoading: (booksLoading) => set({ booksLoading }),
  setHistory: (history) => set({ history }),
  setActiveBook: (activeBook) => set({ activeBook }),
  setPreferences: (preferences) => set({ preferences }),
  updatePreference: (key, value) =>
    set((state) => ({
      preferences: { ...state.preferences, [key]: value },
    })),
  upsertUploadTask: (task) =>
    set((state) => {
      const idx = state.uploadTasks.findIndex((t) => t.id === task.id)
      if (idx === -1) return { uploadTasks: [task, ...state.uploadTasks] }
      const next = [...state.uploadTasks]
      next[idx] = task
      return { uploadTasks: next }
    }),
  removeUploadTask: (id) =>
    set((state) => ({ uploadTasks: state.uploadTasks.filter((t) => t.id !== id) })),
  addToast: (toast) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    set((state) => ({ toasts: [...state.toasts.slice(-3), { ...toast, id }] }))
    if (!toast.action) {
      window.setTimeout(() => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }))
      }, 4200)
    }
    return id
  },
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  setOnline: (isOnline) => set({ isOnline }),
  setPendingSyncCount: (pendingSyncCount) => set({ pendingSyncCount }),
  setIsSyncing: (isSyncing) => set({ isSyncing }),
  setAuthModalOpen: (authModalOpen) => set({ authModalOpen }),
  setSettingsModalOpen: (settingsModalOpen) => set({ settingsModalOpen }),
}))
