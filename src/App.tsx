import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, MailWarning, UploadCloud } from 'lucide-react'
import { formatAuthError, isSupabaseConfigured, supabase, trackEvent } from './lib/supabase'
import {
  clearCachedUser,
  getCachedUser,
  getLocalPreferences,
  saveCachedUser,
  saveLocalPreferences,
} from './lib/db'
import { clearGoogleProviderToken, saveGoogleProviderToken } from './lib/googleDrive'
import {
  clearAllHistory,
  deleteBookEverywhere,
  deleteHistoryEntry,
  ensureUserProfile,
  flushSyncQueue,
  getOrDownloadBookBlob,
  getPendingSyncCount,
  removeLocalBookCache,
  subscribeBooks,
  subscribeHistory,
  syncUserPreferences,
  updateBookVisibility,
  uploadBook,
} from './lib/repository'
import { useAppStore } from './store/useAppStore'
import { DEFAULT_PREFERENCES, type BookRecord, type HistoryEntry } from './types'
import { LandingPage } from './components/LandingPage'
import { Navbar } from './components/Navbar'
import { StoreView } from './components/StoreView'
import { LibraryView } from './components/LibraryView'
import { HistoryView } from './components/HistoryView'
import { AuthModal } from './components/AuthModal'
import { SettingsModal } from './components/SettingsModal'
import { UploadQueue } from './components/UploadQueue'
import { InstallBanner } from './components/InstallBanner'
import { ToastHost } from './components/ToastHost'
import { ReaderView } from './components/Reader/ReaderView'

export function App() {
  const user = useAppStore((s) => s.user)
  const authReady = useAppStore((s) => s.authReady)
  const activeTab = useAppStore((s) => s.activeTab)
  const activeBook = useAppStore((s) => s.activeBook)

  const setUser = useAppStore((s) => s.setUser)
  const setAuthReady = useAppStore((s) => s.setAuthReady)
  const setBooks = useAppStore((s) => s.setBooks)
  const setBooksLoading = useAppStore((s) => s.setBooksLoading)
  const setHistory = useAppStore((s) => s.setHistory)
  const setActiveBook = useAppStore((s) => s.setActiveBook)
  const setPreferences = useAppStore((s) => s.setPreferences)
  const upsertUploadTask = useAppStore((s) => s.upsertUploadTask)
  const removeUploadTask = useAppStore((s) => s.removeUploadTask)
  const addToast = useAppStore((s) => s.addToast)
  const setOnline = useAppStore((s) => s.setOnline)
  const setPendingSyncCount = useAppStore((s) => s.setPendingSyncCount)
  const setIsSyncing = useAppStore((s) => s.setIsSyncing)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const dragCounter = useRef(0)

  // Hydrate local preferences
  useEffect(() => {
    void getLocalPreferences().then((saved) => {
      if (saved) setPreferences({ ...DEFAULT_PREFERENCES, ...saved })
    })
  }, [setPreferences])

  // Flush offline sync queue whenever online or returning to tab
  const runSyncFlush = useCallback(
    async (notifyIfSynced = false) => {
      const current = useAppStore.getState().user
      if (!current || current.isGuest || !navigator.onLine) return
      const pendingBefore = await getPendingSyncCount(current.uid)
      setPendingSyncCount(pendingBefore)
      if (pendingBefore === 0) return

      setIsSyncing(true)
      try {
        const syncedCount = await flushSyncQueue(current)
        const remaining = await getPendingSyncCount(current.uid)
        setPendingSyncCount(remaining)
        if (notifyIfSynced && syncedCount > 0) {
          addToast({
            text: `Synced ${syncedCount} offline update${syncedCount === 1 ? '' : 's'} to your account.`,
            type: 'success',
          })
        }
      } finally {
        setIsSyncing(false)
      }
    },
    [addToast, setPendingSyncCount, setIsSyncing]
  )

  // Online / offline status listener + automatic reconnect sync
  useEffect(() => {
    const onOnline = () => {
      setOnline(true)
      void runSyncFlush(true)
    }
    const onOffline = () => {
      setOnline(false)
      addToast({ text: 'Offline mode — progress saves locally & syncs later.', type: 'info' })
    }
    const onVis = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void runSyncFlush(false)
      }
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [setOnline, addToast, runSyncFlush])

  // Refresh pending offline queue badge periodically while signed in
  useEffect(() => {
    if (!user || user.isGuest) {
      setPendingSyncCount(0)
      return
    }
    void getPendingSyncCount(user.uid).then(setPendingSyncCount)
    const id = window.setInterval(() => {
      void getPendingSyncCount(user.uid).then(setPendingSyncCount)
    }, 3000)
    return () => window.clearInterval(id)
  }, [user, setPendingSyncCount])

  // Surface any OAuth redirect errors cleanly instead of failing silently
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const errDesc =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error')

    if (errDesc) {
      addToast({
        text: `Sign-in failed: ${decodeURIComponent(errDesc.replace(/\+/g, ' '))}`,
        type: 'error',
      })
      window.history.replaceState({}, document.title, window.location.pathname)
    }
  }, [addToast])

  // Supabase Auth subscription with OFFLINE signed-in session persistence:
  // - If previously signed in, the app works fully offline!
  // - If NOT signed in, stays on the Landing Page as usual!
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setUser(null)
      setAuthReady(true)
      return
    }

    const applySessionUser = async (
      sbUser: {
        id: string
        email?: string
        email_confirmed_at?: string | null
        user_metadata?: Record<string, unknown>
        app_metadata?: Record<string, unknown>
      } | null,
      providerToken?: string | null,
      explicitSignOut = false
    ) => {
      if (providerToken) {
        saveGoogleProviderToken(providerToken)
      }

      if (sbUser) {
        const provider = String(sbUser.app_metadata?.provider ?? 'email')
        const meta = sbUser.user_metadata ?? {}
        const displayName =
          (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
          (typeof meta.name === 'string' && meta.name.trim()) ||
          sbUser.email?.split('@')[0] ||
          'Reader'
        const photoURL =
          (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
          (typeof meta.picture === 'string' && meta.picture) ||
          null

        const appUser = {
          uid: sbUser.id,
          displayName,
          email: sbUser.email || '',
          photoURL,
          emailVerified: Boolean(sbUser.email_confirmed_at),
          provider: provider === 'google' ? ('google' as const) : ('password' as const),
          isGuest: false,
        }
        saveCachedUser(appUser)
        setUser(appUser)
        if (navigator.onLine) {
          const remotePrefs = await ensureUserProfile(appUser, useAppStore.getState().preferences)
          if (remotePrefs) {
            const merged = { ...DEFAULT_PREFERENCES, ...remotePrefs }
            setPreferences(merged)
            void saveLocalPreferences(merged)
          }
          void runSyncFlush(true)
        }
      } else {
        // When offline, keep a previously signed-in user logged in so they can read cached books!
        const cached = !explicitSignOut && !navigator.onLine ? getCachedUser() : null
        if (cached) {
          setUser(cached)
        } else {
          if (explicitSignOut) {
            clearCachedUser()
            clearGoogleProviderToken()
          }
          setUser(null)
          setActiveBook(null)
          setBooks([])
          setHistory([])
        }
      }
      setAuthReady(true)
    }

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        void applySessionUser(data.session?.user ?? null, data.session?.provider_token, false)
      })
      .catch(() => {
        const cached = !navigator.onLine ? getCachedUser() : null
        if (cached) setUser(cached)
        setAuthReady(true)
      })

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      void applySessionUser(
        session?.user ?? null,
        session?.provider_token,
        event === 'SIGNED_OUT'
      )
    })

    return () => {
      listener.subscription.unsubscribe()
    }
  }, [setUser, setAuthReady, setPreferences, setActiveBook, setBooks, setHistory, runSyncFlush])

  // Real-time Library & Reading History subscriptions
  useEffect(() => {
    if (!user) return
    setBooksLoading(true)
    const unsubBooks = subscribeBooks(
      user,
      (list) => {
        setBooks(list)
        setBooksLoading(false)
      },
      (err) => {
        setBooksLoading(false)
        addToast({ text: `Sync error: ${err.message}`, type: 'error' })
      }
    )
    const unsubHistory = subscribeHistory(user, setHistory)
    return () => {
      unsubBooks()
      unsubHistory()
    }
  }, [user, setBooks, setBooksLoading, setHistory, addToast])

  // Persist preference changes locally & to Firestore
  const handlePrefsChanged = useCallback(() => {
    const latest = useAppStore.getState().preferences
    void saveLocalPreferences(latest)
    if (user && !user.isGuest) {
      void syncUserPreferences(user, latest)
    }
  }, [user])

  // Handle EPUB/PDF uploads (upload once → access on any device)
  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      if (!user) return
      const arr = Array.from(files)
      for (const file of arr) {
        const taskId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        upsertUploadTask({
          id: taskId,
          fileName: file.name,
          progress: 0,
          status: 'parsing',
        })
        try {
          const result = await uploadBook(file, user, useAppStore.getState().books, {
            onStatus: (status) =>
              upsertUploadTask({ id: taskId, fileName: file.name, progress: 5, status }),
            onProgress: (pct) =>
              upsertUploadTask({
                id: taskId,
                fileName: file.name,
                progress: pct,
                status: 'uploading',
              }),
          })
          if (result.duplicate) {
            upsertUploadTask({
              id: taskId,
              fileName: file.name,
              progress: 100,
              status: 'duplicate',
            })
            addToast({ text: `"${result.book.title}" is already in your library.`, type: 'info' })
          } else {
            trackEvent('book_uploaded', {
              format: result.book.format,
              sizeBytes: result.book.fileSizeBytes,
            })
            upsertUploadTask({
              id: taskId,
              fileName: file.name,
              progress: 100,
              status: 'done',
            })
            window.setTimeout(() => removeUploadTask(taskId), 4500)
          }
        } catch (err) {
          upsertUploadTask({
            id: taskId,
            fileName: file.name,
            progress: 0,
            status: 'error',
            error: err instanceof Error ? err.message : 'Upload failed',
          })
        }
      }
    },
    [user, upsertUploadTask, removeUploadTask, addToast]
  )

  const handleOpenBook = useCallback(
    (book: BookRecord) => {
      trackEvent('book_opened', { format: book.format })
      setActiveBook(book)
    },
    [setActiveBook]
  )

  const handleDownloadBook = async (book: BookRecord) => {
    try {
      addToast({ text: `Downloading "${book.title}" for offline reading…`, type: 'info' })
      await getOrDownloadBookBlob(book)
      setBooks(useAppStore.getState().books.map((b) => (b.id === book.id ? { ...b, cachedLocally: true } : b)))
      addToast({ text: `"${book.title}" saved offline.`, type: 'success' })
    } catch (err) {
      addToast({
        text: err instanceof Error ? err.message : 'Download failed.',
        type: 'error',
      })
    }
  }

  const handleRemoveCache = async (book: BookRecord) => {
    await removeLocalBookCache(book.id)
    setBooks(useAppStore.getState().books.map((b) => (b.id === book.id ? { ...b, cachedLocally: false } : b)))
    addToast({ text: `Removed local copy of "${book.title}". Still safe in cloud.`, type: 'info' })
  }

  const handleToggleVisibility = async (book: BookRecord) => {
    if (!user) return
    const next = book.visibility === 'shared' ? 'private' : 'shared'
    try {
      await updateBookVisibility(user, book, next)
      addToast({
        text:
          next === 'shared'
            ? `"${book.title}" is now shared in the central catalog.`
            : `"${book.title}" is now private to you.`,
        type: 'success',
      })
    } catch (err) {
      addToast({
        text: err instanceof Error ? err.message : 'Unable to update visibility.',
        type: 'error',
      })
    }
  }

  const handleDeleteBook = async (book: BookRecord) => {
    if (!user) return
    if (
      !window.confirm(
        `Delete "${book.title}" permanently${user.isGuest ? '' : ' from cloud storage and all devices'}?`
      )
    ) {
      return
    }
    try {
      await deleteBookEverywhere(book, user)
      trackEvent('book_deleted', { format: book.format })
      addToast({ text: `Deleted "${book.title}".`, type: 'info' })
    } catch (err) {
      addToast({ text: err instanceof Error ? err.message : 'Delete failed.', type: 'error' })
    }
  }

  const handleDeleteHistory = async (entry: HistoryEntry) => {
    if (!user) return
    await deleteHistoryEntry(user, entry.id)
  }

  const handleClearHistory = async () => {
    if (!user) return
    await clearAllHistory(user)
    addToast({ text: 'Reading history cleared.', type: 'info' })
  }

  const handleResendVerify = async () => {
    if (!supabase || !user?.email) return
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: user.email,
      })
      if (error) throw error
      addToast({ text: 'Verification email sent!', type: 'success' })
    } catch (err) {
      addToast({ text: formatAuthError(err), type: 'error' })
    }
  }

  // Global drag-and-drop (inside authenticated app)
  const onDragEnter = (e: React.DragEvent) => {
    if (!user) return
    e.preventDefault()
    dragCounter.current += 1
    if (e.dataTransfer.types.includes('Files')) setDragging(true)
  }
  const onDragLeave = (e: React.DragEvent) => {
    if (!user) return
    e.preventDefault()
    dragCounter.current -= 1
    if (dragCounter.current <= 0) {
      dragCounter.current = 0
      setDragging(false)
    }
  }
  const onDragOver = (e: React.DragEvent) => {
    if (user) e.preventDefault()
  }
  const onDrop = (e: React.DragEvent) => {
    if (!user) return
    e.preventDefault()
    dragCounter.current = 0
    setDragging(false)
    if (e.dataTransfer.files?.length) {
      void handleFiles(e.dataTransfer.files)
    }
  }

  // Smooth initial Auth hydration screen
  if (!authReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper-50 text-paper-900">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-paper-900 text-amber-400 shadow-md">
          <BookOpen className="h-6 w-6 animate-pulse" />
        </div>
        <p className="text-xs font-medium text-paper-700">Loading Chapter Connect…</p>
      </div>
    )
  }

  // Logged-out users ALWAYS see the Landing Page
  if (!user) {
    return (
      <>
        <LandingPage />
        <InstallBanner />
        <ToastHost />
      </>
    )
  }

  return (
    <div
      className="flex min-h-full flex-col bg-paper-50 text-paper-900"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".epub,.pdf,application/epub+zip,application/pdf"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFiles(e.target.files)
            e.target.value = ''
          }
        }}
      />

      {activeBook ? (
        <ReaderView
          book={activeBook}
          onClose={() => setActiveBook(null)}
          onPrefsChanged={handlePrefsChanged}
        />
      ) : (
        <>
          <Navbar onTriggerUpload={() => fileInputRef.current?.click()} />

          {!user.isGuest && user.provider === 'password' && !user.emailVerified && (
            <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-950">
              <span className="inline-flex flex-wrap items-center justify-center gap-2">
                <MailWarning className="h-3.5 w-3.5 text-amber-700" />
                <span>Please verify your email ({user.email}) to secure your account.</span>
                <button
                  onClick={() => void handleResendVerify()}
                  className="font-semibold text-amber-800 underline underline-offset-2 hover:text-amber-950"
                >
                  Resend link
                </button>
              </span>
            </div>
          )}

          {activeTab === 'library' ? (
            <LibraryView
              onOpenBook={handleOpenBook}
              onDownloadBook={(b) => void handleDownloadBook(b)}
              onRemoveCache={(b) => void handleRemoveCache(b)}
              onToggleVisibility={(b) => void handleToggleVisibility(b)}
              onDeleteBook={(b) => void handleDeleteBook(b)}
              onTriggerUpload={() => fileInputRef.current?.click()}
            />
          ) : activeTab === 'store' ? (
            <StoreView key={user.uid} user={user} onDownloadBook={handleDownloadBook} onOpenBook={handleOpenBook} />
          ) : (
            <HistoryView
              onResumeBook={handleOpenBook}
              onDeleteEntry={(e) => void handleDeleteHistory(e)}
              onClearAll={() => void handleClearHistory()}
            />
          )}
        </>
      )}

      {/* Drag & Drop Overlay */}
      {dragging && !activeBook && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-paper-900/60 p-6 backdrop-blur-sm">
          <div className="flex flex-col items-center rounded-3xl border-2 border-dashed border-amber-400 bg-paper-50 px-10 py-12 text-center shadow-2xl">
            <UploadCloud className="h-12 w-12 text-amber-600" />
            <p className="mt-3 text-base font-semibold text-paper-900">
              Drop EPUB or PDF to upload
            </p>
            <p className="mt-1 text-xs text-paper-700">
              Stored once in your library &amp; synced across devices.
            </p>
          </div>
        </div>
      )}

      <AuthModal />
      <SettingsModal />
      <div hidden={Boolean(activeBook)}>
        <UploadQueue />
        <InstallBanner />
      </div>
      <ToastHost />
    </div>
  )
}
export default App
