import {
  BookOpen,
  Cloud,
  CloudOff,
  Download,
  History,
  RefreshCw,
  Settings,
  Upload,
  WifiOff,
  HardDrive,
} from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { usePwaStore } from '../store/usePwaStore'

interface NavbarProps {
  onTriggerUpload: () => void
}

export function Navbar({ onTriggerUpload }: NavbarProps) {
  const user = useAppStore((s) => s.user)
  const activeTab = useAppStore((s) => s.activeTab)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const isOnline = useAppStore((s) => s.isOnline)
  const pendingSyncCount = useAppStore((s) => s.pendingSyncCount)
  const isSyncing = useAppStore((s) => s.isSyncing)
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen)
  const setSettingsModalOpen = useAppStore((s) => s.setSettingsModalOpen)
  const isInstalled = usePwaStore((s) => s.isInstalled)
  const triggerInstall = usePwaStore((s) => s.triggerInstall)

  return (
    <header className="safe-top sticky top-0 z-30 border-b border-paper-200/80 bg-paper-50/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-6">
          <button
            onClick={() => setActiveTab('library')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-paper-900 text-amber-400 shadow-sm">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="hidden sm:block">
              <div className="text-sm font-bold leading-none tracking-tight text-paper-900">
                Folio
              </div>
              <div className="mt-0.5 text-[10px] font-medium uppercase tracking-widest text-paper-700/75">
                Cloud Reader
              </div>
            </div>
          </button>

          {/* Navigation Tabs */}
          <nav className="flex items-center gap-1 rounded-xl bg-paper-100 p-1" aria-label="Main">
            <button
              onClick={() => setActiveTab('library')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'library'
                  ? 'bg-white text-paper-900 shadow-sm'
                  : 'text-paper-700 hover:text-paper-900'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Library
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'history'
                  ? 'bg-white text-paper-900 shadow-sm'
                  : 'text-paper-700 hover:text-paper-900'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              History
            </button>
          </nav>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {!isOnline ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-medium text-amber-900"
              title="Reading offline — changes will sync automatically when reconnected"
            >
              <WifiOff className="h-3 w-3" />
              {pendingSyncCount > 0 ? `Offline · ${pendingSyncCount} queued` : 'Offline'}
            </span>
          ) : isSyncing ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-800">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Syncing…
            </span>
          ) : pendingSyncCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
              <RefreshCw className="h-3 w-3" />
              {pendingSyncCount} pending
            </span>
          ) : null}

          {!isInstalled && (
            <button
              onClick={() => void triggerInstall()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-paper-300 bg-white px-2.5 py-2 text-xs font-medium text-paper-800 transition hover:bg-paper-100"
              title="Install Folio Reader as an app"
            >
              <Download className="h-3.5 w-3.5 text-amber-700" />
              <span className="hidden md:inline">Install</span>
            </button>
          )}

          <button
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-paper-900 px-3.5 py-2 text-xs font-medium text-paper-50 shadow-sm transition hover:bg-paper-800 active:scale-[0.98]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Upload Book</span>
            <span className="sm:hidden">Upload</span>
          </button>

          <button
            onClick={() => setSettingsModalOpen(true)}
            className="rounded-xl border border-paper-200 bg-white p-2 text-paper-700 transition hover:bg-paper-100"
            aria-label="Settings and storage"
            title="Settings & Storage"
          >
            <Settings className="h-4 w-4" />
          </button>

          {user && !user.isGuest ? (
            <button
              onClick={() => setSettingsModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-900 transition hover:bg-emerald-100"
              title={`Synced as ${user.email || user.displayName}`}
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName}
                  className="h-4 w-4 rounded-full object-cover"
                />
              ) : (
                <Cloud className="h-3.5 w-3.5 text-emerald-600" />
              )}
              <span className="hidden md:inline max-w-[110px] truncate">
                {user.displayName || 'Synced'}
              </span>
            </button>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-paper-300 bg-white px-2.5 py-1.5 text-xs font-medium text-paper-800 transition hover:bg-paper-100"
              title="Sign in to sync books & history across devices"
            >
              {user?.isGuest ? (
                <HardDrive className="h-3.5 w-3.5 text-amber-600" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-paper-700" />
              )}
              <span className="hidden md:inline">Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
