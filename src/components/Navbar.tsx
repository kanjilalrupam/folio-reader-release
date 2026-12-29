import {
  BookOpen,
  Cloud,
  CloudOff,
  Download,
  History,
  RefreshCw,
  Settings,
  Store,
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
      <div className="mx-auto flex max-w-7xl flex-wrap items-center py-2 sm:flex-nowrap sm:py-0 justify-between gap-1.5 px-2.5 sm:h-16 sm:gap-3 sm:px-6">
        {/* Brand */}
        <div className="contents">
          <button
            onClick={() => setActiveTab('library')}
            className="flex flex-shrink-0 items-center gap-2 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-paper-900 text-amber-400 shadow-sm sm:h-9 sm:w-9">
              <BookOpen className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="block">
              <div className="text-sm font-bold leading-none tracking-tight text-paper-900">
                Chapter Connect
              </div>
              <div className="mt-0.5 text-[10px] font-medium uppercase tracking-widest text-paper-700/75">
                Cloud Reader
              </div>
            </div>
          </button>

          {/* Navigation Tabs */}
          <nav className="order-last flex w-full gap-1 rounded-xl bg-paper-100 p-1 sm:order-none sm:w-auto" aria-label="Main">
            {([
              ['library', 'Library', BookOpen],
              ['store', 'Store', Store],
              ['history', 'History', History],
            ] as const).map(([tab, label, Icon]) => (
              <button
                key={tab}
                aria-current={activeTab === tab ? 'page' : undefined}
                onClick={() => setActiveTab(tab)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition md:px-3 ${
                  activeTab === tab
                    ? 'bg-white text-paper-900 shadow-sm'
                    : 'text-paper-700 hover:text-paper-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </nav>
        </div>

        {/* Actions */}
        <div className="flex flex-shrink-0 items-center gap-1 lg:gap-2">
          {!isOnline ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[11px] font-medium text-amber-900 sm:px-2.5"
              title="Reading offline — changes will sync automatically when reconnected"
            >
              <WifiOff className="h-3 w-3" />
              <span className="hidden sm:inline">
                {pendingSyncCount > 0 ? `Offline · ${pendingSyncCount} queued` : 'Offline'}
              </span>
            </span>
          ) : isSyncing ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-800 sm:px-2.5"
              title="Syncing changes…"
            >
              <RefreshCw className="h-3 w-3 animate-spin" />
              <span className="hidden sm:inline">Syncing…</span>
            </span>
          ) : pendingSyncCount > 0 ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 sm:px-2.5"
              title={`${pendingSyncCount} pending changes`}
            >
              <RefreshCw className="h-3 w-3" />
              <span className="hidden sm:inline">{pendingSyncCount} pending</span>
            </span>
          ) : null}

          {!isInstalled && (
            <button
              onClick={() => void triggerInstall()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-paper-300 bg-white p-1.5 text-xs font-medium text-paper-800 transition hover:bg-paper-100 sm:px-2.5 sm:py-2"
              title="Install Chapter Connect as an app"
            >
              <Download className="h-3.5 w-3.5 text-amber-700" />
              <span className="hidden lg:inline">Install</span>
            </button>
          )}

          <button
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-paper-900 p-1.5 text-xs font-medium text-paper-50 shadow-sm transition hover:bg-paper-800 active:scale-[0.98] sm:px-3.5 sm:py-2"
            aria-label="Upload Book"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Upload Book</span>
          </button>

          <button
            onClick={() => setSettingsModalOpen(true)}
            className="rounded-xl border border-paper-200 bg-white p-1.5 text-paper-700 transition hover:bg-paper-100 sm:p-2"
            aria-label="Settings and storage"
            title="Settings & Storage"
          >
            <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>

          {user && !user.isGuest ? (
            <button
              onClick={() => setSettingsModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 p-1.5 text-xs font-medium text-emerald-900 transition hover:bg-emerald-100 sm:px-2.5 sm:py-1.5"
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
              <span className="hidden lg:inline max-w-[110px] truncate">
                {user.displayName || 'Synced'}
              </span>
            </button>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-paper-300 bg-white p-1.5 text-xs font-medium text-paper-800 transition hover:bg-paper-100 sm:px-2.5 sm:py-1.5"
              title="Sign in to sync books & history across devices"
            >
              {user?.isGuest ? (
                <HardDrive className="h-3.5 w-3.5 text-amber-600" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-paper-700" />
              )}
              <span className="hidden lg:inline">Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
