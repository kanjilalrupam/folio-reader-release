import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Cloud,
  Download,
  HardDrive,
  LogOut,
  MailCheck,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { formatBytes } from '../lib/crypto'
import {
  clearAllLocalBookBlobs,
  clearCachedUser,
  getLocalCacheStats,
  getPreferredStorageProvider,
  setPreferredStorageProvider,
} from '../lib/db'
import {
  clearGoogleProviderToken,
  GDRIVE_SCOPE,
  hasGoogleDriveToken,
} from '../lib/googleDrive'
import { getUserSupabaseUsedBytes, MAX_BOOK_BYTES, USER_SUPABASE_QUOTA_BYTES } from '../lib/repository'
import { formatAuthError, supabase, trackEvent } from '../lib/supabase'
import { useAppStore } from '../store/useAppStore'
import { usePwaStore } from '../store/usePwaStore'
import type { StorageProvider } from '../types'

export function SettingsModal() {
  const open = useAppStore((s) => s.settingsModalOpen)
  const setOpen = useAppStore((s) => s.setSettingsModalOpen)
  const user = useAppStore((s) => s.user)
  const setUser = useAppStore((s) => s.setUser)
  const setActiveBook = useAppStore((s) => s.setActiveBook)
  const books = useAppStore((s) => s.books)
  const pendingSyncCount = useAppStore((s) => s.pendingSyncCount)
  const addToast = useAppStore((s) => s.addToast)
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen)
  const isInstalled = usePwaStore((s) => s.isInstalled)
  const triggerInstall = usePwaStore((s) => s.triggerInstall)

  const [displayName, setDisplayName] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [storagePref, setStoragePref] = useState<StorageProvider>(() =>
    getPreferredStorageProvider()
  )
  const [driveConnected, setDriveConnected] = useState(() => hasGoogleDriveToken())
  const [cacheStats, setCacheStats] = useState<{
    cachedBooks: number
    cachedBytes: number
    quotaBytes: number | null
    usageBytes: number | null
  } | null>(null)

  useEffect(() => {
    if (open) {
      setDisplayName(user?.displayName ?? '')
      setStoragePref(getPreferredStorageProvider())
      setDriveConnected(hasGoogleDriveToken())
      void getLocalCacheStats().then(setCacheStats)
    }
  }, [open, user?.displayName])

  if (!open) return null

  const usedSupabaseBytes =
    user && !user.isGuest ? getUserSupabaseUsedBytes(books, user.uid) : 0
  const quotaPct = Math.min(100, (usedSupabaseBytes / USER_SUPABASE_QUOTA_BYTES) * 100)
  const cloudQuota = formatBytes(USER_SUPABASE_QUOTA_BYTES)
  const driveBookCount =
    user && !user.isGuest
      ? books.filter((b) => b.uploadedBy === user.uid && b.storageProvider === 'gdrive').length
      : 0

  const handleSaveName = async () => {
    if (!supabase || !user || user.isGuest || !displayName.trim()) return
    setSavingName(true)
    try {
      const next = displayName.trim().slice(0, 120)
      const [{ error: authErr }, { error: dbErr }] = await Promise.all([
        supabase.auth.updateUser({ data: { full_name: next } }),
        supabase
          .from('profiles')
          .update({ display_name: next, updated_at: new Date().toISOString() })
          .eq('id', user.uid),
      ])
      if (authErr) throw authErr
      if (dbErr) throw dbErr
      setUser({ ...user, displayName: next })
      addToast({ text: 'Display name updated.', type: 'success' })
    } catch (err) {
      addToast({ text: formatAuthError(err), type: 'error' })
    } finally {
      setSavingName(false)
    }
  }

  const handleChooseStorage = (provider: StorageProvider) => {
    setStoragePref(provider)
    setPreferredStorageProvider(provider)
    addToast({
      text:
        provider === 'gdrive'
          ? 'New uploads will go to your Google Drive and won’t count toward your Chapter Connect Cloud quota.'
          : `New uploads will use Chapter Connect Cloud (${cloudQuota} limit).`,
      type: 'info',
    })
  }

  const handleReconnectDrive = async () => {
    if (!supabase) return
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        scopes: GDRIVE_SCOPE,
        queryParams: { access_type: 'offline', prompt: 'consent' },
      },
    })
    if (error) {
      addToast({ text: formatAuthError(error), type: 'error' })
    }
  }

  const handleResendVerification = async () => {
    if (!supabase || !user?.email) return
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: user.email,
      })
      if (error) throw error
      addToast({ text: 'Verification email sent. Check your inbox.', type: 'success' })
    } catch (err) {
      addToast({ text: formatAuthError(err), type: 'error' })
    }
  }

  const handleClearCache = async () => {
    if (!user || user.isGuest) {
      addToast({
        text: 'Sign in before clearing local files so you don’t lose offline books.',
        type: 'warning',
      })
      return
    }
    if (
      !window.confirm(
        'Remove all locally downloaded book files from this device? Your books remain safe in the cloud.'
      )
    ) {
      return
    }
    await clearAllLocalBookBlobs()
    setCacheStats(await getLocalCacheStats())
    addToast({ text: 'Cleared offline book cache on this device.', type: 'success' })
  }

  const handleSignOut = async () => {
    clearCachedUser()
    clearGoogleProviderToken()
    if (supabase && user && !user.isGuest) {
      await supabase.auth.signOut().catch(() => undefined)
      trackEvent('logout')
      setActiveBook(null)
      setUser(null)
      setOpen(false)
      addToast({ text: 'Signed out cleanly.', type: 'info' })
    } else if (user?.isGuest) {
      setActiveBook(null)
      setUser(null)
      setOpen(false)
    } else {
      setOpen(false)
      setAuthModalOpen(true)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-paper-200 bg-paper-50 p-6 shadow-2xl">
        <button
          onClick={() => setOpen(false)}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-paper-700 hover:bg-paper-100"
          aria-label="Close settings"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 id="settings-modal-title" className="text-lg font-semibold text-paper-900">
          Account &amp; Storage
        </h2>
        <p className="mt-0.5 text-xs text-paper-700">
          Manage your profile, {cloudQuota} cloud quota, Google Drive option, and offline sync.
        </p>

        <div className="mt-5 space-y-4">
          {/* Account Card */}
          <div className="space-y-3 rounded-xl border border-paper-200 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName}
                    className="h-10 w-10 flex-shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div
                    className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${
                      user && !user.isGuest
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-paper-100 text-paper-700'
                    }`}
                  >
                    {user && !user.isGuest ? (
                      <Cloud className="h-5 w-5" />
                    ) : (
                      <HardDrive className="h-5 w-5" />
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-paper-900">
                    {user && !user.isGuest ? user.displayName || 'Reader' : 'Offline Preview'}
                  </p>
                  <p className="truncate text-xs text-paper-700">
                    {user && !user.isGuest ? user.email || 'Cloud synced' : 'Local browser storage'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => void handleSignOut()}
                className="inline-flex flex-shrink-0 items-center gap-1 rounded-lg border border-paper-200 px-2.5 py-1.5 text-xs font-medium text-paper-800 hover:bg-paper-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                {user && !user.isGuest ? 'Sign out' : 'Exit preview'}
              </button>
            </div>

            {user && !user.isGuest && (
              <>
                <div className="flex gap-2 border-t border-paper-100 pt-3">
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Display name"
                    className="flex-1 rounded-lg border border-paper-200 px-2.5 py-1.5 text-xs outline-none focus:border-amber-600"
                  />
                  <button
                    onClick={() => void handleSaveName()}
                    disabled={savingName || !displayName.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-paper-900 px-3 py-1.5 text-xs font-medium text-paper-50 hover:bg-paper-800 disabled:opacity-50"
                  >
                    <Save className="h-3 w-3" />
                    Save
                  </button>
                </div>

                {user.provider === 'password' && !user.emailVerified && (
                  <button
                    onClick={() => void handleResendVerification()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                  >
                    <MailCheck className="h-3.5 w-3.5" />
                    Email not verified — Resend verification link
                  </button>
                )}
              </>
            )}
          </div>

          {/* Cloud Storage Quota & Google Drive Switch */}
          {user && !user.isGuest && (
            <div className="space-y-3 rounded-xl border border-paper-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-paper-900">Cloud Storage Quota</span>
                <span
                  className={`font-semibold tabular-nums ${
                    quotaPct >= 85 ? 'text-red-600' : 'text-paper-800'
                  }`}
                >
                  {formatBytes(usedSupabaseBytes)} / {cloudQuota}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-paper-100">
                <div
                  className={`h-full rounded-full transition-all ${
                    quotaPct >= 85 ? 'bg-red-500' : 'bg-amber-600'
                  }`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
              <p className="text-xs text-paper-600">Up to {formatBytes(MAX_BOOK_BYTES)} per book.</p>

              {user.provider === 'google' && (
                <div className="space-y-2 border-t border-paper-100 pt-3">
                  <div className="text-[11px] font-semibold text-paper-900">
                    Upload destination for new books
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => handleChooseStorage('supabase')}
                      className={`rounded-xl border p-2.5 text-left text-[11px] transition ${
                        storagePref === 'supabase'
                          ? 'border-amber-500 bg-amber-50 text-amber-950'
                          : 'border-paper-200 text-paper-700 hover:bg-paper-50'
                      }`}
                    >
                      <div className="font-semibold">Chapter Connect Cloud</div>
                      <div className="text-[10px] opacity-75">{cloudQuota} · Can share</div>
                    </button>
                    <button
                      onClick={() => handleChooseStorage('gdrive')}
                      className={`rounded-xl border p-2.5 text-left text-[11px] transition ${
                        storagePref === 'gdrive'
                          ? 'border-blue-500 bg-blue-50 text-blue-950'
                          : 'border-paper-200 text-paper-700 hover:bg-paper-50'
                      }`}
                    >
                      <div className="font-semibold">My Google Drive</div>
                      <div className="text-[10px] opacity-75">
                        15 GB free · {driveBookCount} books
                      </div>
                    </button>
                  </div>

                  {driveConnected ? (
                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Google Drive connected (uses private Folio Reader folder)</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => void handleReconnectDrive()}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-medium text-blue-900 hover:bg-blue-100"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Connect / Reconnect Google Drive
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Offline Cache & Sync Queue */}
          <div className="space-y-3 rounded-xl border border-paper-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-paper-900">Saved offline on this device</span>
              <span className="font-semibold tabular-nums text-paper-800">
                {cacheStats
                  ? `${cacheStats.cachedBooks} files · ${formatBytes(cacheStats.cachedBytes)}`
                  : '…'}
              </span>
            </div>
            {user && !user.isGuest && (
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-paper-900">Pending offline sync</span>
                <span
                  className={`font-semibold tabular-nums ${
                    pendingSyncCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {pendingSyncCount > 0 ? `${pendingSyncCount} queued` : 'All synced'}
                </span>
              </div>
            )}
            {cacheStats?.quotaBytes && (
              <div className="pt-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-paper-100">
                  <div
                    className="h-full rounded-full bg-amber-600"
                    style={{
                      width: `${Math.min(100, ((cacheStats.usageBytes ?? 0) / cacheStats.quotaBytes) * 100)}%`,
                    }}
                  />
                </div>
                <p className="mt-1 text-[10px] text-paper-700/75">
                  Browser quota: {formatBytes(cacheStats.usageBytes ?? 0)} /{' '}
                  {formatBytes(cacheStats.quotaBytes)}
                </p>
              </div>
            )}

            <button
              onClick={() => void handleClearCache()}
              disabled={!user || user.isGuest || !cacheStats || cacheStats.cachedBooks === 0}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-paper-200 px-3 py-2 text-xs font-medium text-paper-800 transition hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Free up device space
            </button>
          </div>

          {!isInstalled && (
            <button
              onClick={() => {
                setOpen(false)
                void triggerInstall()
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-950 transition hover:bg-amber-100"
            >
              <Download className="h-4 w-4 text-amber-700" />
              Install Folio Reader App
            </button>
          )}

          <div className="flex items-start gap-2 rounded-xl bg-paper-100 p-3 text-[11px] leading-relaxed text-paper-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-700" />
            <p>
              While offline, reading progress, history, and highlights save locally and sync
              automatically as soon as your connection returns.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
