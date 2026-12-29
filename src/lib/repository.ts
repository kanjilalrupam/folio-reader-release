import { supabase } from './supabase'
import {
  deleteFileFromStorage,
  downloadBlobFromStorage,
  isSupabaseConfigured,
  uploadFileToStorage,
} from './supabaseStorage'
import {
  deleteFileFromGoogleDrive,
  downloadBlobFromGoogleDrive,
  hasGoogleDriveToken,
  uploadFileToGoogleDrive,
} from './googleDrive'
import {
  enqueueSyncOp,
  getPendingSyncCount,
  getPendingSyncItems,
  getPreferredStorageProvider,
  localDb,
  removeSyncOps,
  requestPersistentStorage,
} from './db'
import { computeSha256, formatBytes } from './crypto'
import { getDeviceId, getDeviceLabel } from './device'
import { parseEpubMetadata } from './epubParser'
import { compressCoverToWebp } from './image'
import { parsePdfMetadata } from './pdfParser'
import type {
  AnnotationRecord,
  AppUser,
  BookFormat,
  BookProgress,
  BookRecord,
  BookVisibility,
  HistoryEntry,
  StorageProvider,
  UserPreferences,
} from '../types'

export const USER_SUPABASE_QUOTA_BYTES = 250 * 1024 * 1024
export const MAX_BOOK_BYTES = 100 * 1024 * 1024

export function getUserSupabaseUsedBytes(books: BookRecord[], uid: string): number {
  return books
    .filter((b) => b.uploadedBy === uid && (b.storageProvider ?? 'supabase') === 'supabase')
    .reduce((sum, b) => sum + b.fileSizeBytes, 0)
}

function isOnlineNow(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

function toMillis(value: unknown, fallback = Date.now()): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? fallback : parsed
  }
  return fallback
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export function detectBookFormat(file: File): BookFormat | null {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.epub') || file.type === 'application/epub+zip') return 'epub'
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf'
  return null
}

// --- Cover URL cache & in-flight deduplication (eliminates N+1 downloads & createObjectURL leaks) ---
const coverUrlCache = new Map<string, string>()
const coverInFlight = new Map<string, Promise<string | null>>()

function revokeCachedCover(bookId: string): void {
  const existing = coverUrlCache.get(bookId)
  if (existing) {
    URL.revokeObjectURL(existing)
    coverUrlCache.delete(bookId)
  }
}

/**
 * Resolves cover object URLs for a list of items in ONE batched IndexedDB lookup,
 * deduplicates concurrent Storage downloads per bookId, and reuses object URLs.
 */
async function resolveCoverUrlsBatch(
  items: Array<{ id: string; coverPath: string | null }>
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>()
  const uniqueMissingIds: string[] = []
  const pathById = new Map<string, string | null>()

  for (const item of items) {
    if (!pathById.has(item.id)) {
      pathById.set(item.id, item.coverPath)
    }
    const cachedUrl = coverUrlCache.get(item.id)
    if (cachedUrl) {
      result.set(item.id, cachedUrl)
    } else if (!uniqueMissingIds.includes(item.id)) {
      uniqueMissingIds.push(item.id)
    }
  }

  if (uniqueMissingIds.length === 0) return result

  // Single batched IndexedDB read instead of N separate gets!
  const localBlobs = await localDb.coverBlobs.bulkGet(uniqueMissingIds)
  const needsRemote: Array<{ id: string; coverPath: string }> = []

  uniqueMissingIds.forEach((id, idx) => {
    const entry = localBlobs[idx]
    if (entry?.blob) {
      const url = URL.createObjectURL(entry.blob)
      coverUrlCache.set(id, url)
      result.set(id, url)
    } else {
      const cp = pathById.get(id)
      if (cp && isSupabaseConfigured && isOnlineNow()) {
        needsRemote.push({ id, coverPath: cp })
      } else {
        result.set(id, null)
      }
    }
  })

  if (needsRemote.length > 0) {
    await Promise.all(
      needsRemote.map(async ({ id, coverPath }) => {
        let p = coverInFlight.get(id)
        if (!p) {
          p = (async () => {
            try {
              const blob = await downloadBlobFromStorage(coverPath)
              await localDb.coverBlobs.put({ bookId: id, blob, savedAt: Date.now() })
              const url = URL.createObjectURL(blob)
              coverUrlCache.set(id, url)
              return url
            } catch {
              return null
            } finally {
              coverInFlight.delete(id)
            }
          })()
          coverInFlight.set(id, p)
        }
        result.set(id, await p)
      })
    )
  }

  return result
}

/**
 * Ensures we have a displayable object URL for a single book cover.
 */
export async function resolveCoverUrl(book: {
  id: string
  coverPath: string | null
}): Promise<string | null> {
  const map = await resolveCoverUrlsBatch([book])
  return map.get(book.id) ?? null
}

/**
 * Upload once to either:
 *  - Central Supabase Storage (per-user quota enforced here and in Postgres)
 *  - User's own Google Drive (`Folio Reader` folder, `drive.file` scope, exempt from the cloud quota)
 */
export async function uploadBook(
  file: File,
  user: AppUser,
  existingBooks: BookRecord[],
  callbacks: {
    visibility?: BookVisibility
    catalogMetadata?: Pick<BookRecord, 'title' | 'author'>
    coverBlob?: Blob | null
    storageProvider?: StorageProvider
    onProgress?: (pct: number) => void
    onStatus?: (status: 'parsing' | 'uploading') => void
  } = {}
): Promise<{ book: BookRecord; duplicate: boolean }> {
  const format = detectBookFormat(file)
  if (!format) {
    throw new Error('Only EPUB and PDF files are supported right now.')
  }

  const useCloud = !user.isGuest && Boolean(supabase && isSupabaseConfigured)
  if (useCloud && !isOnlineNow()) {
    throw new Error('You are offline. Reconnect to upload new books to the cloud.')
  }

  const chosenProvider: StorageProvider =
    callbacks.storageProvider ??
    (user.provider === 'google' && getPreferredStorageProvider() === 'gdrive'
      ? 'gdrive'
      : 'supabase')

  if (useCloud && chosenProvider === 'gdrive' && !hasGoogleDriveToken()) {
    throw new Error(
      'Google Drive is not connected right now. Click "Reconnect Google Drive" in Account & Storage, or switch back to Chapter Connect Cloud.'
    )
  }

  // Enforce quota upfront with a clear, friendly error before parsing
  if (file.size <= 0 || file.size > MAX_BOOK_BYTES) {
    throw new Error(`File must be between 1 byte and ${formatBytes(MAX_BOOK_BYTES)}.`)
  }
  if (useCloud && chosenProvider === 'supabase') {
    const usedBytes = getUserSupabaseUsedBytes(existingBooks, user.uid)
    if (usedBytes + file.size > USER_SUPABASE_QUOTA_BYTES) {
      const remainingMb = Math.max(0, (USER_SUPABASE_QUOTA_BYTES - usedBytes) / (1024 * 1024)).toFixed(1)
      throw new Error(
        `Not enough cloud storage (${remainingMb} MB left of your ${formatBytes(USER_SUPABASE_QUOTA_BYTES)} limit). ${
          user.provider === 'google'
            ? 'Switch to Google Drive storage in Account & Storage or delete an older upload.'
            : 'Delete an older uploaded book to free up space.'
        }`
      )
    }
  }

  callbacks.onStatus?.('parsing')
  const sha256 = await computeSha256(file)
  const dup = existingBooks.find((b) => b.sha256 === sha256)
  if (dup) {
    if (
      useCloud &&
      supabase &&
      chosenProvider === 'supabase' &&
      dup.uploadStatus === 'failed' &&
      dup.uploadedBy === user.uid &&
      dup.storagePath
    ) {
      callbacks.onStatus?.('uploading')
      const contentType = format === 'epub' ? 'application/epub+zip' : 'application/pdf'
      await localDb.bookBlobs.put({
        bookId: dup.id,
        blob: file,
        sizeBytes: file.size,
        savedAt: Date.now(),
      })
      await uploadFileToStorage(dup.storagePath, file, contentType, callbacks.onProgress)
      await supabase
        .from('books')
        .update({ upload_status: 'ready', updated_at: new Date().toISOString() })
        .eq('id', dup.id)
      const healed = { ...dup, uploadStatus: 'ready' as const, cachedLocally: true, updatedAt: Date.now() }
      await localDb.books.put({ ...healed, coverUrl: undefined, cachedLocally: undefined })
      if (!dup.inMyLibrary) {
        await ensureLibraryEntry(user, healed)
      }
      return { book: healed, duplicate: true }
    }
    if (!dup.inMyLibrary) {
      await ensureLibraryEntry(user, dup)
    }
    return { book: dup, duplicate: true }
  }

  const parsed =
    format === 'epub' ? await parseEpubMetadata(file) : await parsePdfMetadata(file)
  const fallbackCover = !parsed.coverBlob && callbacks.coverBlob
    ? ((await compressCoverToWebp(callbacks.coverBlob)) ?? callbacks.coverBlob)
    : null
  const meta = fallbackCover ? { ...parsed, coverBlob: fallbackCover } : parsed

  const bookId = makeUuid()
  const now = Date.now()
  const deviceId = getDeviceId()
  // Google Drive files belong solely to the user's Drive, so they are always private
  const visibility: BookVisibility =
    chosenProvider === 'gdrive' ? 'private' : (callbacks.visibility ?? 'shared')

  const storagePath = useCloud
    ? chosenProvider === 'supabase'
      ? `books/${bookId}.${format}`
      : `gdrive://pending-${bookId}`
    : null
  const coverPath =
    useCloud && meta.coverBlob && chosenProvider === 'supabase' ? `covers/${bookId}.webp` : null

  const bookRecord: BookRecord = {
    id: bookId,
    title: callbacks.catalogMetadata?.title ?? meta.title,
    author: callbacks.catalogMetadata?.author ?? meta.author,
    format,
    language: meta.language,
    sha256,
    fileSizeBytes: file.size,
    storagePath,
    storageProvider: chosenProvider,
    coverPath,
    uploadStatus: useCloud ? 'uploading' : 'ready',
    uploadedBy: user.uid,
    visibility,
    inMyLibrary: true,
    status: 'unread',
    progress: {
      cfi: null,
      page: format === 'pdf' ? 1 : null,
      fraction: 0,
      chapterTitle: null,
      updatedAt: now,
      deviceId,
    },
    collectionIds: [],
    addedAt: now,
    lastOpenedAt: null,
    updatedAt: now,
    cachedLocally: true,
    coverUrl: meta.coverBlob ? URL.createObjectURL(meta.coverBlob) : null,
  }

  // Save locally first so opening on this device is instant & offline-ready
  await localDb.bookBlobs.put({
    bookId,
    blob: file,
    sizeBytes: file.size,
    savedAt: now,
  })
  if (meta.coverBlob) {
    revokeCachedCover(bookId)
    await localDb.coverBlobs.put({
      bookId,
      blob: meta.coverBlob,
      savedAt: now,
    })
  }
  const coverUrl = meta.coverBlob ? URL.createObjectURL(meta.coverBlob) : null
  if (coverUrl) coverUrlCache.set(bookId, coverUrl)
  bookRecord.coverUrl = coverUrl
  await localDb.books.put({ ...bookRecord, coverUrl: undefined, cachedLocally: undefined })
  void requestPersistentStorage()

  if (!useCloud || !supabase) {
    callbacks.onProgress?.(100)
    return { book: bookRecord, duplicate: false }
  }

  callbacks.onStatus?.('uploading')

  let finalStoragePath = storagePath
  if (chosenProvider === 'gdrive') {
    try {
      // Upload directly into the user's own Google Drive (`Folio Reader` folder)
      finalStoragePath = await uploadFileToGoogleDrive(
        `${bookRecord.title.slice(0, 80)}.${format}`,
        file,
        format === 'epub' ? 'application/epub+zip' : 'application/pdf',
        callbacks.onProgress
      )
    } catch (err) {
      // Clean up optimistic local entry so a failed Drive upload doesn't linger in Library
      await localDb.books.delete(bookId)
      await localDb.bookBlobs.delete(bookId)
      await localDb.coverBlobs.delete(bookId)
      throw err
    }
  }

  // Postgres also checks the per-user quota for Supabase uploads.
  const { error: insertErr } = await supabase.from('books').insert({
    id: bookId,
    title: bookRecord.title,
    author: bookRecord.author,
    format: bookRecord.format,
    language: bookRecord.language,
    sha256: bookRecord.sha256,
    file_size_bytes: bookRecord.fileSizeBytes,
    storage_path: finalStoragePath,
    storage_provider: chosenProvider,
    cover_path: bookRecord.coverPath,
    upload_status: chosenProvider === 'gdrive' ? 'ready' : 'uploading',
    uploaded_by: user.uid,
    visibility,
  })
  if (insertErr) {
    if (chosenProvider === 'gdrive' && finalStoragePath) {
      await deleteFileFromGoogleDrive(finalStoragePath)
    }
    await localDb.books.delete(bookId)
    await localDb.bookBlobs.delete(bookId)
    throw new Error(insertErr.message)
  }

  await ensureLibraryEntry(user, { ...bookRecord, storagePath: finalStoragePath })

  if (chosenProvider === 'supabase') {
    try {
      if (meta.coverBlob && coverPath) {
        await uploadFileToStorage(coverPath, meta.coverBlob, meta.coverBlob.type || 'image/webp')
      }
      if (finalStoragePath) {
        const contentType = format === 'epub' ? 'application/epub+zip' : 'application/pdf'
        await uploadFileToStorage(finalStoragePath, file, contentType, callbacks.onProgress)
      }
      await supabase
        .from('books')
        .update({ upload_status: 'ready', updated_at: new Date().toISOString() })
        .eq('id', bookId)
    } catch (err) {
      await localDb.books.update(bookId, { uploadStatus: 'failed', updatedAt: Date.now() })
      await supabase
        .from('books')
        .update({ upload_status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', bookId)
      throw err
    }
  }

  const readyRecord = { ...bookRecord, storagePath: finalStoragePath, uploadStatus: 'ready' as const }
  await localDb.books.put({ ...readyRecord, coverUrl: undefined, cachedLocally: undefined })
  return { book: readyRecord, duplicate: false }
}

export async function ensureLibraryEntry(user: AppUser, book: BookRecord): Promise<void> {
  if (user.isGuest || !supabase || !isOnlineNow()) return
  await supabase.from('user_library').upsert(
    {
      user_id: user.uid,
      book_id: book.id,
      status: 'unread',
      progress_page: book.format === 'pdf' ? 1 : null,
      progress_fraction: 0,
      progress_device_id: getDeviceId(),
    },
    { onConflict: 'user_id,book_id', ignoreDuplicates: true }
  )
}

export async function updateBookVisibility(
  user: AppUser,
  book: BookRecord,
  visibility: BookVisibility
): Promise<void> {
  if ((book.storageProvider ?? 'supabase') === 'gdrive' && visibility === 'shared') {
    throw new Error('Google Drive books are private to your account and cannot be shared in the catalog.')
  }
  await localDb.books.update(book.id, { visibility, updatedAt: Date.now() })
  if (user.isGuest || !supabase) return
  if (book.uploadedBy !== user.uid) {
    throw new Error('Only the uploader can change visibility for this book.')
  }
  const { error } = await supabase
    .from('books')
    .update({ visibility, updated_at: new Date().toISOString() })
    .eq('id', book.id)
  if (error) throw new Error(error.message)
}

export async function getOrDownloadBookBlob(
  book: BookRecord,
  onProgress?: (label: string) => void
): Promise<Blob> {
  const cached = await localDb.bookBlobs.get(book.id)
  if (cached) return cached.blob

  if (!book.storagePath) {
    throw new Error('This book is not cached locally on this device.')
  }
  if (!isOnlineNow()) {
    throw new Error('You are offline and this book hasn’t been downloaded on this device yet.')
  }

  let blob: Blob
  if (book.storageProvider === 'gdrive' || book.storagePath.startsWith('gdrive://')) {
    onProgress?.('Downloading from your Google Drive…')
    blob = await downloadBlobFromGoogleDrive(book.storagePath)
  } else {
    onProgress?.('Downloading from cloud library…')
    blob = await downloadBlobFromStorage(book.storagePath, book.fileSizeBytes)
  }

  await localDb.bookBlobs.put({
    bookId: book.id,
    blob,
    sizeBytes: blob.size,
    savedAt: Date.now(),
  })
  void requestPersistentStorage()
  return blob
}

export async function removeLocalBookCache(bookId: string): Promise<void> {
  await localDb.bookBlobs.delete(bookId)
}

export async function getCachedBookIds(): Promise<Set<string>> {
  const keys = await localDb.bookBlobs.toCollection().primaryKeys()
  return new Set(keys)
}

export async function removeBookFromLibrary(book: BookRecord, user: AppUser): Promise<void> {
  await localDb.bookBlobs.delete(book.id)
  if (user.isGuest || !supabase) return
  await Promise.all([
    supabase.from('annotations').delete().eq('user_id', user.uid).eq('book_id', book.id),
    supabase.from('user_library').delete().eq('user_id', user.uid).eq('book_id', book.id),
  ])
}

export async function deleteBookEverywhere(book: BookRecord, user: AppUser): Promise<void> {
  revokeCachedCover(book.id)
  await Promise.all([
    localDb.bookBlobs.delete(book.id),
    localDb.coverBlobs.delete(book.id),
    localDb.books.delete(book.id),
    localDb.history.where('bookId').equals(book.id).delete(),
    localDb.annotations.where('bookId').equals(book.id).delete(),
  ])

  if (user.isGuest || !supabase) return

  if (book.uploadedBy !== user.uid) {
    await removeBookFromLibrary(book, user)
    return
  }

  const fileDeletes: Promise<unknown>[] = []
  if (book.storageProvider === 'gdrive' || book.storagePath?.startsWith('gdrive://')) {
    if (book.storagePath) fileDeletes.push(deleteFileFromGoogleDrive(book.storagePath))
  } else {
    if (book.storagePath) fileDeletes.push(deleteFileFromStorage(book.storagePath, book.fileSizeBytes))
    if (book.coverPath) fileDeletes.push(deleteFileFromStorage(book.coverPath))
  }
  await Promise.all(fileDeletes)

  const { error } = await supabase.from('books').delete().eq('id', book.id)
  if (error) throw new Error(error.message)
}

async function emitLocalBooks(user: AppUser, onData: (books: BookRecord[]) => void) {
  const [rows, cachedIds] = await Promise.all([localDb.books.toArray(), getCachedBookIds()])
  rows.sort((a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt))
  const coverMap = await resolveCoverUrlsBatch(
    rows.map((b) => ({ id: b.id, coverPath: b.coverPath }))
  )
  const enriched = rows.map((b) => ({
    ...b,
    uploadedBy: b.uploadedBy || user.uid,
    visibility: b.visibility || 'private',
    storageProvider: b.storageProvider || (b.storagePath?.startsWith('gdrive://') ? 'gdrive' : 'supabase'),
    inMyLibrary: b.inMyLibrary ?? true,
    cachedLocally: cachedIds.has(b.id),
    coverUrl: coverMap.get(b.id) ?? null,
  }))
  onData(enriched)
}

export function subscribeBooks(
  user: AppUser,
  onData: (books: BookRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  // Always hydrate instantly from IndexedDB first (instant offline rendering!)
  void emitLocalBooks(user, onData)

  if (user.isGuest || !supabase) {
    const interval = window.setInterval(() => {
      void emitLocalBooks(user, onData)
    }, 2500)
    return () => window.clearInterval(interval)
  }

  const sb = supabase
  let active = true

  const fetchAndEmit = async () => {
    if (!isOnlineNow()) {
      await emitLocalBooks(user, onData)
      return
    }
    try {
      const [booksRes, libRes, cachedIds] = await Promise.all([
        sb.from('books').select('*').order('created_at', { ascending: false }),
        sb.from('user_library').select('*').eq('user_id', user.uid),
        getCachedBookIds(),
      ])

      if (booksRes.error) {
        await emitLocalBooks(user, onData)
        onError?.(new Error(booksRes.error.message))
        return
      }

      const libMap = new Map<string, Record<string, unknown>>()
      for (const row of (libRes.data ?? []) as Array<Record<string, unknown>>) {
        libMap.set(String(row.book_id), row)
      }

      // Preserve any newer offline local progress that hasn't finished flushing yet!
      const localMap = new Map<string, BookRecord>()
      const localRows = await localDb.books.toArray()
      for (const lr of localRows) localMap.set(lr.id, lr)

      const rawBooks = (booksRes.data ?? []) as Array<Record<string, unknown>>
      const toCache: BookRecord[] = []

      const records: BookRecord[] = rawBooks.map((row) => {
        const id = String(row.id)
        const lib = libMap.get(id)
        const local = localMap.get(id)
        const format: BookFormat = row.format === 'pdf' ? 'pdf' : 'epub'
        const remoteProgUpdated = toMillis(lib?.progress_updated_at ?? row.created_at)
        const useLocalProg = Boolean(local && local.progress.updatedAt > remoteProgUpdated)

        const record: BookRecord = {
          id,
          title: String(row.title ?? 'Untitled'),
          author: String(row.author ?? 'Unknown Author'),
          format,
          language: typeof row.language === 'string' ? row.language : null,
          sha256: String(row.sha256 ?? ''),
          fileSizeBytes: Number(row.file_size_bytes ?? 0),
          storagePath: typeof row.storage_path === 'string' ? row.storage_path : null,
          storageProvider: row.storage_provider === 'gdrive' ? 'gdrive' : 'supabase',
          coverPath: typeof row.cover_path === 'string' ? row.cover_path : null,
          uploadStatus:
            row.upload_status === 'uploading' || row.upload_status === 'failed'
              ? row.upload_status
              : 'ready',
          uploadedBy: String(row.uploaded_by ?? ''),
          visibility: row.visibility === 'private' ? 'private' : 'shared',
          inMyLibrary: Boolean(lib) || row.uploaded_by === user.uid,
          status: useLocalProg
            ? local!.status
            : lib?.status === 'reading' || lib?.status === 'finished'
              ? lib.status
              : 'unread',
          progress: useLocalProg
            ? local!.progress
            : {
                cfi: typeof lib?.progress_cfi === 'string' ? lib.progress_cfi : null,
                page:
                  typeof lib?.progress_page === 'number'
                    ? lib.progress_page
                    : format === 'pdf'
                      ? 1
                      : null,
                fraction: typeof lib?.progress_fraction === 'number' ? lib.progress_fraction : 0,
                chapterTitle:
                  typeof lib?.progress_chapter === 'string' ? lib.progress_chapter : null,
                updatedAt: remoteProgUpdated,
                deviceId:
                  typeof lib?.progress_device_id === 'string'
                    ? lib.progress_device_id
                    : 'unknown',
              },
          collectionIds: Array.isArray(lib?.collection_ids)
            ? (lib.collection_ids as string[])
            : [],
          addedAt: lib?.added_at ? toMillis(lib.added_at) : toMillis(row.created_at),
          lastOpenedAt: useLocalProg
            ? local!.lastOpenedAt
            : lib?.last_opened_at
              ? toMillis(lib.last_opened_at)
              : null,
          updatedAt: useLocalProg
            ? local!.updatedAt
            : toMillis(lib?.updated_at ?? row.updated_at),
          cachedLocally: cachedIds.has(id),
        }

        toCache.push({ ...record, coverUrl: undefined, cachedLocally: undefined })
        return record
      })

      // Single batched IndexedDB write + single batched cover lookup!
      const [coverMap] = await Promise.all([
        resolveCoverUrlsBatch(records.map((r) => ({ id: r.id, coverPath: r.coverPath }))),
        toCache.length > 0 ? localDb.books.bulkPut(toCache) : Promise.resolve(),
      ])
      for (const r of records) {
        r.coverUrl = coverMap.get(r.id) ?? null
      }

      records.sort((a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt))
      if (active) onData(records)
    } catch {
      if (active) await emitLocalBooks(user, onData)
    }
  }

  void fetchAndEmit()

  let debounceTimer: number | null = null
  const scheduleFetch = () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null
      void fetchAndEmit()
    }, 150)
  }

  const channel = sb
    .channel(`books-sync-${user.uid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'books' }, scheduleFetch)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'user_library', filter: `user_id=eq.${user.uid}` },
      scheduleFetch
    )
    .subscribe()

  return () => {
    active = false
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)
    void sb.removeChannel(channel)
  }
}

async function emitLocalHistory(onData: (entries: HistoryEntry[]) => void) {
  const rows = await localDb.history.orderBy('lastActiveAt').reverse().limit(100).toArray()
  const coverMap = await resolveCoverUrlsBatch(
    rows.map((h) => ({ id: h.bookId, coverPath: h.coverPath }))
  )
  const enriched = rows.map((h) => ({
    ...h,
    coverUrl: coverMap.get(h.bookId) ?? null,
  }))
  onData(enriched)
}

export function subscribeHistory(
  user: AppUser,
  onData: (entries: HistoryEntry[]) => void
): () => void {
  // Hydrate instantly from local IndexedDB
  void emitLocalHistory(onData)

  if (user.isGuest || !supabase) {
    const interval = window.setInterval(() => {
      void emitLocalHistory(onData)
    }, 3000)
    return () => window.clearInterval(interval)
  }

  const sb = supabase
  let active = true

  const fetchAndEmit = async () => {
    if (!isOnlineNow()) {
      await emitLocalHistory(onData)
      return
    }
    const { data, error } = await sb
      .from('reading_history')
      .select('*')
      .eq('user_id', user.uid)
      .order('last_active_at', { ascending: false })
      .limit(100)

    if (error || !active) {
      if (active) await emitLocalHistory(onData)
      return
    }

    const rawRows = (data ?? []) as Array<Record<string, unknown>>
    const entries: HistoryEntry[] = rawRows.map((row) => ({
      id: String(row.id),
      bookId: String(row.book_id ?? ''),
      bookTitle: String(row.book_title ?? 'Untitled'),
      bookAuthor: String(row.book_author ?? 'Unknown Author'),
      coverPath: typeof row.cover_path === 'string' ? row.cover_path : null,
      deviceId: String(row.device_id ?? 'unknown'),
      deviceLabel: String(row.device_label ?? 'Device'),
      chapterTitle: typeof row.chapter_title === 'string' ? row.chapter_title : null,
      fraction: typeof row.fraction === 'number' ? row.fraction : 0,
      durationSeconds: typeof row.duration_seconds === 'number' ? row.duration_seconds : 0,
      openedAt: toMillis(row.opened_at),
      lastActiveAt: toMillis(row.last_active_at),
    }))

    // Single batched IDB bulkPut + deduplicated batched cover lookup!
    const [coverMap] = await Promise.all([
      resolveCoverUrlsBatch(entries.map((e) => ({ id: e.bookId, coverPath: e.coverPath }))),
      entries.length > 0 ? localDb.history.bulkPut(entries) : Promise.resolve(),
    ])
    if (active) {
      onData(entries.map((e) => ({ ...e, coverUrl: coverMap.get(e.bookId) ?? null })))
    }
  }

  void fetchAndEmit()

  let debounceTimer: number | null = null
  const scheduleFetch = () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null
      void fetchAndEmit()
    }, 150)
  }

  const channel = sb
    .channel(`history-sync-${user.uid}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'reading_history', filter: `user_id=eq.${user.uid}` },
      scheduleFetch
    )
    .subscribe()

  return () => {
    active = false
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)
    void sb.removeChannel(channel)
  }
}

export async function startHistorySession(user: AppUser, book: BookRecord): Promise<string> {
  const id = makeUuid()
  const now = Date.now()
  const entry: HistoryEntry = {
    id,
    bookId: book.id,
    bookTitle: book.title,
    bookAuthor: book.author,
    coverPath: book.coverPath,
    deviceId: getDeviceId(),
    deviceLabel: getDeviceLabel(),
    chapterTitle: book.progress.chapterTitle,
    fraction: book.progress.fraction,
    durationSeconds: 0,
    openedAt: now,
    lastActiveAt: now,
  }

  // Always record locally first (instant offline resilience!)
  await localDb.history.put(entry)
  await localDb.books.update(book.id, { lastOpenedAt: now, updatedAt: now }).catch(() => undefined)

  if (user.isGuest || !supabase) return id

  if (!isOnlineNow()) {
    await enqueueSyncOp({
      id: `history_start:${id}`,
      userId: user.uid,
      kind: 'history_start',
      payload: entry as unknown as Record<string, unknown>,
      updatedAt: now,
    })
    return id
  }

  try {
    // Only upsert user_library when opening a shared book not yet on the user's shelf
    if (!book.inMyLibrary) {
      await ensureLibraryEntry(user, book)
    }
    const isoNow = new Date(now).toISOString()
    const { error } = await supabase.from('reading_history').insert({
      id,
      user_id: user.uid,
      book_id: entry.bookId,
      book_title: entry.bookTitle,
      book_author: entry.bookAuthor,
      cover_path: entry.coverPath,
      device_id: entry.deviceId,
      device_label: entry.deviceLabel,
      chapter_title: entry.chapterTitle,
      fraction: entry.fraction,
      duration_seconds: 0,
      opened_at: isoNow,
      last_active_at: isoNow,
    })
    if (error) throw error
    await supabase
      .from('user_library')
      .update({ last_opened_at: isoNow, updated_at: isoNow })
      .eq('user_id', user.uid)
      .eq('book_id', book.id)
  } catch {
    await enqueueSyncOp({
      id: `history_start:${id}`,
      userId: user.uid,
      kind: 'history_start',
      payload: entry as unknown as Record<string, unknown>,
      updatedAt: now,
    })
  }

  return id
}

export async function updateHistorySession(
  user: AppUser,
  historyId: string,
  patch: { chapterTitle: string | null; fraction: number; durationSeconds: number }
): Promise<void> {
  const now = Date.now()
  const clampedFraction = Math.min(1, Math.max(0, patch.fraction))
  const clampedDuration = Math.min(86400, Math.max(0, Math.round(patch.durationSeconds)))

  await localDb.history
    .update(historyId, {
      chapterTitle: patch.chapterTitle,
      fraction: clampedFraction,
      durationSeconds: clampedDuration,
      lastActiveAt: now,
    })
    .catch(() => undefined)

  if (user.isGuest || !supabase) return

  const payload = {
    historyId,
    chapterTitle: patch.chapterTitle,
    fraction: clampedFraction,
    durationSeconds: clampedDuration,
    lastActiveAt: now,
  }

  if (!isOnlineNow()) {
    await enqueueSyncOp({
      id: `history_update:${historyId}`,
      userId: user.uid,
      kind: 'history_update',
      payload,
      updatedAt: now,
    })
    return
  }

  const { error } = await supabase
    .from('reading_history')
    .update({
      chapter_title: patch.chapterTitle,
      fraction: clampedFraction,
      duration_seconds: clampedDuration,
      last_active_at: new Date(now).toISOString(),
    })
    .eq('id', historyId)
    .eq('user_id', user.uid)

  if (error) {
    await enqueueSyncOp({
      id: `history_update:${historyId}`,
      userId: user.uid,
      kind: 'history_update',
      payload,
      updatedAt: now,
    })
  }
}

export async function deleteHistoryEntry(user: AppUser, historyId: string): Promise<void> {
  await localDb.history.delete(historyId)
  if (user.isGuest || !supabase) return

  if (!isOnlineNow()) {
    await enqueueSyncOp({
      id: `history_delete:${historyId}`,
      userId: user.uid,
      kind: 'history_delete',
      payload: { historyId },
      updatedAt: Date.now(),
    })
    return
  }
  await supabase.from('reading_history').delete().eq('id', historyId).eq('user_id', user.uid)
}

export async function clearAllHistory(user: AppUser): Promise<void> {
  await localDb.history.clear()
  if (user.isGuest || !supabase || !isOnlineNow()) return
  await supabase.from('reading_history').delete().eq('user_id', user.uid)
}

export async function saveBookProgress(
  user: AppUser,
  bookId: string,
  progress: Omit<BookProgress, 'updatedAt' | 'deviceId'>
): Promise<void> {
  const now = Date.now()
  const clampedFraction = Math.min(1, Math.max(0, progress.fraction))
  const status =
    clampedFraction >= 0.98 ? 'finished' : clampedFraction > 0.01 ? 'reading' : 'unread'
  const deviceId = getDeviceId()

  // ALWAYS update IndexedDB immediately so offline reading never loses a single page!
  await localDb.books
    .update(bookId, {
      status,
      progress: { ...progress, fraction: clampedFraction, updatedAt: now, deviceId },
      lastOpenedAt: now,
      updatedAt: now,
    })
    .catch(() => undefined)

  if (user.isGuest || !supabase) return

  const payload = {
    bookId,
    status,
    cfi: progress.cfi,
    page: progress.page,
    fraction: clampedFraction,
    chapterTitle: progress.chapterTitle,
    deviceId,
    updatedAt: now,
  }

  if (!isOnlineNow()) {
    await enqueueSyncOp({
      id: `progress:${bookId}`,
      userId: user.uid,
      kind: 'progress',
      payload,
      updatedAt: now,
    })
    return
  }

  const isoNow = new Date(now).toISOString()
  const { error } = await supabase.from('user_library').upsert(
    {
      user_id: user.uid,
      book_id: bookId,
      status,
      progress_cfi: progress.cfi,
      progress_page: progress.page,
      progress_fraction: clampedFraction,
      progress_chapter: progress.chapterTitle,
      progress_device_id: deviceId,
      progress_updated_at: isoNow,
      last_opened_at: isoNow,
      updated_at: isoNow,
    },
    { onConflict: 'user_id,book_id' }
  )

  if (error) {
    await enqueueSyncOp({
      id: `progress:${bookId}`,
      userId: user.uid,
      kind: 'progress',
      payload,
      updatedAt: now,
    })
  }
}

export function subscribeAnnotations(
  user: AppUser,
  bookId: string,
  onData: (annotations: AnnotationRecord[]) => void
): () => void {
  const emitLocal = async () => {
    const rows = await localDb.annotations.where('bookId').equals(bookId).toArray()
    rows.sort((a, b) => b.createdAt - a.createdAt)
    onData(rows)
  }

  void emitLocal()

  if (user.isGuest || !supabase) {
    const interval = window.setInterval(() => {
      void emitLocal()
    }, 1500)
    return () => window.clearInterval(interval)
  }

  const sb = supabase
  let active = true

  const fetchAndEmit = async () => {
    if (!isOnlineNow()) {
      await emitLocal()
      return
    }
    const { data, error } = await sb
      .from('annotations')
      .select('*')
      .eq('user_id', user.uid)
      .eq('book_id', bookId)
      .order('created_at', { ascending: false })

    if (error || !active) {
      if (active) await emitLocal()
      return
    }

    const items: AnnotationRecord[] = ((data ?? []) as Array<Record<string, unknown>>).map(
      (row) => ({
        id: String(row.id),
        bookId,
        type: row.type === 'bookmark' ? 'bookmark' : 'highlight',
        color:
          row.color === 'yellow' ||
          row.color === 'green' ||
          row.color === 'blue' ||
          row.color === 'pink'
            ? row.color
            : null,
        cfi: String(row.cfi ?? ''),
        page: typeof row.page === 'number' ? row.page : null,
        excerpt: String(row.excerpt ?? ''),
        note: String(row.note ?? ''),
        chapterTitle: typeof row.chapter_title === 'string' ? row.chapter_title : null,
        createdAt: toMillis(row.created_at),
        updatedAt: toMillis(row.updated_at),
      })
    )
    if (items.length > 0) {
      await localDb.annotations.bulkPut(items)
    }
    if (active) onData(items)
  }

  void fetchAndEmit()

  let debounceTimer: number | null = null
  const scheduleFetch = () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null
      void fetchAndEmit()
    }, 150)
  }

  const channel = sb
    .channel(`annotations-sync-${user.uid}-${bookId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'annotations', filter: `book_id=eq.${bookId}` },
      scheduleFetch
    )
    .subscribe()

  return () => {
    active = false
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)
    void sb.removeChannel(channel)
  }
}

export async function addAnnotation(
  user: AppUser,
  bookId: string,
  payload: Omit<AnnotationRecord, 'id' | 'bookId' | 'createdAt' | 'updatedAt'>
): Promise<AnnotationRecord> {
  const id = makeUuid()
  const now = Date.now()
  const record: AnnotationRecord = {
    id,
    bookId,
    ...payload,
    excerpt: payload.excerpt.slice(0, 5000),
    note: payload.note.slice(0, 10000),
    createdAt: now,
    updatedAt: now,
  }

  await localDb.annotations.put(record)
  if (user.isGuest || !supabase) return record

  if (!isOnlineNow()) {
    await enqueueSyncOp({
      id: `annotation_add:${id}`,
      userId: user.uid,
      kind: 'annotation_add',
      payload: record as unknown as Record<string, unknown>,
      updatedAt: now,
    })
    return record
  }

  const isoNow = new Date(now).toISOString()
  const { error } = await supabase.from('annotations').insert({
    id,
    user_id: user.uid,
    book_id: bookId,
    type: record.type,
    color: record.color,
    cfi: record.cfi,
    page: record.page,
    excerpt: record.excerpt,
    note: record.note,
    chapter_title: record.chapterTitle,
    created_at: isoNow,
    updated_at: isoNow,
  })
  if (error) {
    await enqueueSyncOp({
      id: `annotation_add:${id}`,
      userId: user.uid,
      kind: 'annotation_add',
      payload: record as unknown as Record<string, unknown>,
      updatedAt: now,
    })
  }
  return record
}

export async function updateAnnotationNote(
  user: AppUser,
  _bookId: string,
  annotationId: string,
  note: string,
  color?: AnnotationRecord['color']
): Promise<void> {
  const now = Date.now()
  const trimmed = note.slice(0, 10000)
  await localDb.annotations.update(annotationId, {
    note: trimmed,
    ...(color !== undefined ? { color } : {}),
    updatedAt: now,
  })
  if (user.isGuest || !supabase) return

  const payload = { annotationId, note: trimmed, color, updatedAt: now }
  if (!isOnlineNow()) {
    await enqueueSyncOp({
      id: `annotation_update:${annotationId}`,
      userId: user.uid,
      kind: 'annotation_update',
      payload,
      updatedAt: now,
    })
    return
  }

  const { error } = await supabase
    .from('annotations')
    .update({
      note: trimmed,
      ...(color !== undefined ? { color } : {}),
      updated_at: new Date(now).toISOString(),
    })
    .eq('id', annotationId)
    .eq('user_id', user.uid)

  if (error) {
    await enqueueSyncOp({
      id: `annotation_update:${annotationId}`,
      userId: user.uid,
      kind: 'annotation_update',
      payload,
      updatedAt: now,
    })
  }
}

export async function deleteAnnotation(
  user: AppUser,
  _bookId: string,
  annotationId: string
): Promise<void> {
  await localDb.annotations.delete(annotationId)
  if (user.isGuest || !supabase) return

  if (!isOnlineNow()) {
    await enqueueSyncOp({
      id: `annotation_delete:${annotationId}`,
      userId: user.uid,
      kind: 'annotation_delete',
      payload: { annotationId },
      updatedAt: Date.now(),
    })
    return
  }
  await supabase.from('annotations').delete().eq('id', annotationId).eq('user_id', user.uid)
}

export async function syncUserPreferences(
  user: AppUser,
  prefs: UserPreferences
): Promise<void> {
  if (user.isGuest || !supabase) return
  const now = Date.now()
  if (!isOnlineNow()) {
    await enqueueSyncOp({
      id: `preferences:${user.uid}`,
      userId: user.uid,
      kind: 'preferences',
      payload: { prefs },
      updatedAt: now,
    })
    return
  }

  const { error } = await supabase.from('profiles').upsert(
    {
      id: user.uid,
      display_name: user.displayName.slice(0, 120),
      email: user.email.slice(0, 254),
      preferences: prefs,
      updated_at: new Date(now).toISOString(),
    },
    { onConflict: 'id' }
  )
  if (error) {
    await enqueueSyncOp({
      id: `preferences:${user.uid}`,
      userId: user.uid,
      kind: 'preferences',
      payload: { prefs },
      updatedAt: now,
    })
  }
}

export async function ensureUserProfile(
  user: AppUser,
  defaultPrefs: UserPreferences
): Promise<UserPreferences | null> {
  if (user.isGuest || !supabase || !isOnlineNow()) return null
  const { data } = await supabase
    .from('profiles')
    .select('preferences')
    .eq('id', user.uid)
    .maybeSingle()

  if (data?.preferences) {
    return data.preferences as UserPreferences
  }

  await supabase.from('profiles').upsert(
    {
      id: user.uid,
      display_name: user.displayName.slice(0, 120),
      email: user.email.slice(0, 254),
      preferences: defaultPrefs,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  )
  return defaultPrefs
}

/**
 * Replays all locally queued offline mutations to Supabase Postgres in BATCHES
 * (eliminating N+1 per-item SELECT/UPSERT round-trips on reconnect!).
 * Uses timestamp comparison on progress updates so an older offline device never
 * overwrites a newer reading position from another device.
 */
export async function flushSyncQueue(user: AppUser): Promise<number> {
  if (user.isGuest || !supabase || !isOnlineNow()) return 0

  const items = await getPendingSyncItems(user.uid)
  if (items.length === 0) return 0

  const syncedIds: string[] = []

  // Group queue items by operation kind for batched network calls
  const progressItems = items.filter((i) => i.kind === 'progress')
  const historyStartItems = items.filter((i) => i.kind === 'history_start')
  const historyUpdateItems = items.filter((i) => i.kind === 'history_update')
  const historyDeleteItems = items.filter((i) => i.kind === 'history_delete')
  const annAddItems = items.filter((i) => i.kind === 'annotation_add')
  const annUpdateItems = items.filter((i) => i.kind === 'annotation_update')
  const annDeleteItems = items.filter((i) => i.kind === 'annotation_delete')
  const prefItems = items.filter((i) => i.kind === 'preferences')

  // 1. Batched progress sync (1 SELECT + 1 UPSERT instead of 2*N round-trips!)
  if (progressItems.length > 0) {
    try {
      const bookIds = progressItems.map((i) => String(i.payload.bookId))
      const { data: remoteRows } = await supabase
        .from('user_library')
        .select('book_id, progress_updated_at')
        .eq('user_id', user.uid)
        .in('book_id', bookIds)

      const remoteTsMap = new Map<string, number>()
      for (const r of (remoteRows ?? []) as Array<{ book_id: string; progress_updated_at: string | null }>) {
        remoteTsMap.set(r.book_id, r.progress_updated_at ? toMillis(r.progress_updated_at, 0) : 0)
      }

      const toUpsert = progressItems
        .filter((i) => {
          const localTs = Number(i.payload.updatedAt || i.updatedAt)
          return localTs >= (remoteTsMap.get(String(i.payload.bookId)) ?? 0)
        })
        .map((i) => {
          const p = i.payload
          const isoTs = new Date(Number(p.updatedAt || i.updatedAt)).toISOString()
          return {
            user_id: user.uid,
            book_id: String(p.bookId),
            status: p.status as string,
            progress_cfi: (p.cfi as string | null) ?? null,
            progress_page: (p.page as number | null) ?? null,
            progress_fraction: Number(p.fraction ?? 0),
            progress_chapter: (p.chapterTitle as string | null) ?? null,
            progress_device_id: String(p.deviceId ?? getDeviceId()),
            progress_updated_at: isoTs,
            last_opened_at: isoTs,
            updated_at: isoTs,
          }
        })

      if (toUpsert.length > 0) {
        const { error } = await supabase
          .from('user_library')
          .upsert(toUpsert, { onConflict: 'user_id,book_id' })
        if (error) throw error
      }
      syncedIds.push(...progressItems.map((i) => i.id))
    } catch {
      // keep in queue for retry
    }
  }

  // 2. Batched history creates (must run before updates)
  if (historyStartItems.length > 0) {
    try {
      const rows = historyStartItems.map((i) => {
        const p = i.payload
        return {
          id: String(p.id),
          user_id: user.uid,
          book_id: String(p.bookId),
          book_title: String(p.bookTitle),
          book_author: String(p.bookAuthor),
          cover_path: (p.coverPath as string | null) ?? null,
          device_id: String(p.deviceId),
          device_label: String(p.deviceLabel),
          chapter_title: (p.chapterTitle as string | null) ?? null,
          fraction: Number(p.fraction ?? 0),
          duration_seconds: Number(p.durationSeconds ?? 0),
          opened_at: new Date(Number(p.openedAt ?? i.updatedAt)).toISOString(),
          last_active_at: new Date(Number(p.lastActiveAt ?? i.updatedAt)).toISOString(),
        }
      })
      const { error } = await supabase.from('reading_history').upsert(rows, { onConflict: 'id' })
      if (error) throw error
      syncedIds.push(...historyStartItems.map((i) => i.id))
    } catch {
      // keep in queue
    }
  }

  // 3. History updates (parallelized instead of serial)
  if (historyUpdateItems.length > 0) {
    await Promise.all(
      historyUpdateItems.map(async (item) => {
        const p = item.payload
        const { error } = await supabase!
          .from('reading_history')
          .update({
            chapter_title: (p.chapterTitle as string | null) ?? null,
            fraction: Number(p.fraction ?? 0),
            duration_seconds: Number(p.durationSeconds ?? 0),
            last_active_at: new Date(Number(p.lastActiveAt ?? item.updatedAt)).toISOString(),
          })
          .eq('id', String(p.historyId))
          .eq('user_id', user.uid)
        if (!error) syncedIds.push(item.id)
      })
    )
  }

  // 4. Batched history deletes
  if (historyDeleteItems.length > 0) {
    try {
      const ids = historyDeleteItems.map((i) => String(i.payload.historyId))
      const { error } = await supabase
        .from('reading_history')
        .delete()
        .eq('user_id', user.uid)
        .in('id', ids)
      if (!error) syncedIds.push(...historyDeleteItems.map((i) => i.id))
    } catch {
      // keep in queue
    }
  }

  // 5. Batched annotation inserts
  if (annAddItems.length > 0) {
    try {
      const rows = annAddItems.map((i) => {
        const p = i.payload
        return {
          id: String(p.id),
          user_id: user.uid,
          book_id: String(p.bookId),
          type: String(p.type),
          color: (p.color as string | null) ?? null,
          cfi: String(p.cfi ?? ''),
          page: (p.page as number | null) ?? null,
          excerpt: String(p.excerpt ?? ''),
          note: String(p.note ?? ''),
          chapter_title: (p.chapterTitle as string | null) ?? null,
          created_at: new Date(Number(p.createdAt ?? i.updatedAt)).toISOString(),
          updated_at: new Date(Number(p.updatedAt ?? i.updatedAt)).toISOString(),
        }
      })
      const { error } = await supabase.from('annotations').upsert(rows, { onConflict: 'id' })
      if (!error) syncedIds.push(...annAddItems.map((i) => i.id))
    } catch {
      // keep in queue
    }
  }

  // 6. Annotation updates (parallelized)
  if (annUpdateItems.length > 0) {
    await Promise.all(
      annUpdateItems.map(async (item) => {
        const p = item.payload
        const { error } = await supabase!
          .from('annotations')
          .update({
            note: String(p.note ?? ''),
            ...(p.color !== undefined ? { color: p.color } : {}),
            updated_at: new Date(Number(p.updatedAt ?? item.updatedAt)).toISOString(),
          })
          .eq('id', String(p.annotationId))
          .eq('user_id', user.uid)
        if (!error) syncedIds.push(item.id)
      })
    )
  }

  // 7. Batched annotation deletes
  if (annDeleteItems.length > 0) {
    try {
      const ids = annDeleteItems.map((i) => String(i.payload.annotationId))
      const { error } = await supabase
        .from('annotations')
        .delete()
        .eq('user_id', user.uid)
        .in('id', ids)
      if (!error) syncedIds.push(...annDeleteItems.map((i) => i.id))
    } catch {
      // keep in queue
    }
  }

  // 8. Preferences (latest wins — single upsert)
  if (prefItems.length > 0) {
    const latest = prefItems[prefItems.length - 1]
    try {
      const { error } = await supabase.from('profiles').upsert(
        {
          id: user.uid,
          display_name: user.displayName.slice(0, 120),
          email: user.email.slice(0, 254),
          preferences: latest.payload.prefs,
          updated_at: new Date(latest.updatedAt).toISOString(),
        },
        { onConflict: 'id' }
      )
      if (!error) syncedIds.push(...prefItems.map((i) => i.id))
    } catch {
      // keep in queue
    }
  }

  // Single batched IndexedDB delete
  await removeSyncOps(syncedIds)
  return syncedIds.length
}

export { getPendingSyncCount }
