import Dexie, { type Table } from 'dexie'
import type {
  AnnotationRecord,
  AppUser,
  BookRecord,
  HistoryEntry,
  StorageProvider,
  UserPreferences,
} from '../types'

export interface LocalBookBlob {
  bookId: string
  blob: Blob
  sizeBytes: number
  savedAt: number
}

export interface LocalCoverBlob {
  bookId: string
  blob: Blob
  savedAt: number
}

export interface LocalMetaEntry {
  key: string
  value: unknown
}

export type SyncOperationKind =
  | 'progress'
  | 'history_start'
  | 'history_update'
  | 'history_delete'
  | 'annotation_add'
  | 'annotation_update'
  | 'annotation_delete'
  | 'preferences'

export interface SyncQueueItem {
  /** Deterministic key allows coalescing rapid updates (e.g. `progress:{bookId}`) */
  id: string
  userId: string
  kind: SyncOperationKind
  payload: Record<string, unknown>
  updatedAt: number
}

class FolioDatabase extends Dexie {
  bookBlobs!: Table<LocalBookBlob, string>
  coverBlobs!: Table<LocalCoverBlob, string>
  books!: Table<BookRecord, string>
  history!: Table<HistoryEntry, string>
  annotations!: Table<AnnotationRecord, string>
  meta!: Table<LocalMetaEntry, string>
  syncQueue!: Table<SyncQueueItem, string>

  constructor() {
    super('folio-reader-db')
    this.version(1).stores({
      bookBlobs: 'bookId, savedAt',
      coverBlobs: 'bookId, savedAt',
      books: 'id, sha256, status, lastOpenedAt, addedAt',
      history: 'id, bookId, lastActiveAt, openedAt',
      annotations: 'id, bookId, type, createdAt',
      meta: 'key',
    })
    this.version(2).stores({
      bookBlobs: 'bookId, savedAt',
      coverBlobs: 'bookId, savedAt',
      books: 'id, sha256, status, lastOpenedAt, addedAt',
      history: 'id, bookId, lastActiveAt, openedAt',
      annotations: 'id, bookId, type, createdAt',
      meta: 'key',
      syncQueue: 'id, userId, kind, updatedAt',
    })
  }
}

export const localDb = new FolioDatabase()

// --- Offline Signed-In User Cache (enables offline reading ONLY if previously signed in) ---
const CACHED_USER_KEY = 'folio-cached-auth-user'
const PREFERRED_STORAGE_KEY = 'folio-preferred-storage'

export function saveCachedUser(user: AppUser): void {
  try {
    if (!user.isGuest) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user))
    }
  } catch {
    // ignore storage errors
  }
}

export function getCachedUser(): AppUser | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AppUser
    if (parsed && parsed.uid && !parsed.isGuest) return parsed
    return null
  } catch {
    return null
  }
}

export function clearCachedUser(): void {
  try {
    localStorage.removeItem(CACHED_USER_KEY)
  } catch {
    // ignore
  }
}

export function getPreferredStorageProvider(): StorageProvider {
  try {
    const val = localStorage.getItem(PREFERRED_STORAGE_KEY)
    return val === 'gdrive' ? 'gdrive' : 'supabase'
  } catch {
    return 'supabase'
  }
}

export function setPreferredStorageProvider(provider: StorageProvider): void {
  try {
    localStorage.setItem(PREFERRED_STORAGE_KEY, provider)
  } catch {
    // ignore
  }
}

// --- Preferences ---
export async function getLocalPreferences(): Promise<UserPreferences | null> {
  const entry = await localDb.meta.get('preferences')
  return (entry?.value as UserPreferences) ?? null
}

export async function saveLocalPreferences(prefs: UserPreferences): Promise<void> {
  await localDb.meta.put({ key: 'preferences', value: prefs })
}

// --- Offline Sync Queue ---
export async function enqueueSyncOp(item: SyncQueueItem): Promise<void> {
  await localDb.syncQueue.put(item)
}

export async function getPendingSyncCount(userId: string): Promise<number> {
  return await localDb.syncQueue.where('userId').equals(userId).count()
}

export async function getPendingSyncItems(userId: string): Promise<SyncQueueItem[]> {
  const items = await localDb.syncQueue.where('userId').equals(userId).toArray()
  // Sort chronologically so creates (e.g. history_start) always replay before updates
  items.sort((a, b) => a.updatedAt - b.updatedAt)
  return items
}

export async function removeSyncOp(id: string): Promise<void> {
  await localDb.syncQueue.delete(id)
}

export async function removeSyncOps(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  await localDb.syncQueue.bulkDelete(ids)
}

// --- Storage Quota & Persistence ---
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    try {
      const persisted = await navigator.storage.persisted()
      if (persisted) return true
      return await navigator.storage.persist()
    } catch {
      return false
    }
  }
  return false
}

export async function getLocalCacheStats(): Promise<{
  cachedBooks: number
  cachedBytes: number
  quotaBytes: number | null
  usageBytes: number | null
}> {
  const blobs = await localDb.bookBlobs.toArray()
  const cachedBytes = blobs.reduce((sum, b) => sum + b.sizeBytes, 0)

  let quotaBytes: number | null = null
  let usageBytes: number | null = null
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate()
      quotaBytes = estimate.quota ?? null
      usageBytes = estimate.usage ?? null
    } catch {
      // ignore
    }
  }

  return {
    cachedBooks: blobs.length,
    cachedBytes,
    quotaBytes,
    usageBytes,
  }
}

export async function clearAllLocalBookBlobs(): Promise<void> {
  await localDb.bookBlobs.clear()
}
