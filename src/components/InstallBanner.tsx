import { useEffect } from 'react'
import { Download, Monitor, RefreshCw, Share, Smartphone, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { usePwaStore, type BeforeInstallPromptEvent } from '../store/usePwaStore'

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPhone|iPad|iPod/i.test(navigator.userAgent)
}

export function InstallBanner() {
  const deferredPrompt = usePwaStore((s) => s.deferredPrompt)
  const isInstalled = usePwaStore((s) => s.isInstalled)
  const installGuideOpen = usePwaStore((s) => s.installGuideOpen)
  const bannerDismissed = usePwaStore((s) => s.bannerDismissed)

  const setDeferredPrompt = usePwaStore((s) => s.setDeferredPrompt)
  const setIsInstalled = usePwaStore((s) => s.setIsInstalled)
  const setInstallGuideOpen = usePwaStore((s) => s.setInstallGuideOpen)
  const setBannerDismissed = usePwaStore((s) => s.setBannerDismissed)
  const triggerInstall = usePwaStore((s) => s.triggerInstall)

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  // Capture browser install event & installed state globally
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
    }
    const onAppInstalled = () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
      setInstallGuideOpen(false)
    }
    const mq = window.matchMedia('(display-mode: standalone)')
    const onDisplayChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsInstalled(true)
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onAppInstalled)
    mq.addEventListener('change', onDisplayChange)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onAppInstalled)
      mq.removeEventListener('change', onDisplayChange)
    }
  }, [setDeferredPrompt, setIsInstalled, setInstallGuideOpen])

  const ios = isIos()

  return (
    <>
      {/* Service Worker Update Toast */}
      {needRefresh && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-xl border border-paper-300 bg-paper-900 px-4 py-3 text-xs text-paper-50 shadow-xl">
          <RefreshCw className="h-4 w-4 text-amber-400" />
          <span>New version available.</span>
          <button
            onClick={() => void updateServiceWorker(true)}
            className="rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-paper-950 hover:bg-amber-400"
          >
            Reload
          </button>
          <button
            onClick={() => setNeedRefresh(false)}
            className="text-paper-300 hover:text-white"
            aria-label="Dismiss update"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Subtle Floating Banner when native browser prompt is ready */}
      {!needRefresh && !isInstalled && deferredPrompt && !bannerDismissed && (
        <div className="fixed bottom-4 left-4 z-40 flex items-center gap-3 rounded-xl border border-paper-200 bg-white px-4 py-2.5 text-xs shadow-lg">
          <Download className="h-4 w-4 text-amber-600" />
          <span className="font-medium text-paper-900">Install Chapter Connect for offline reading</span>
          <button
            onClick={() => void triggerInstall()}
            className="rounded-lg bg-paper-900 px-2.5 py-1 font-semibold text-paper-50 hover:bg-paper-800"
          >
            Install
          </button>
          <button
            onClick={() => setBannerDismissed(true)}
            className="text-paper-700 hover:text-paper-900"
            aria-label="Dismiss install banner"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Manual Install Guide Modal (for iOS Safari, Firefox, or before prompt fires) */}
      {installGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="relative w-full max-w-sm rounded-2xl border border-paper-200 bg-paper-50 p-6 shadow-2xl">
            <button
              onClick={() => setInstallGuideOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-paper-700 hover:bg-paper-100"
              aria-label="Close install guide"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-paper-900 text-amber-400">
                <Download className="h-5 w-5" />
              </div>
              <div>
                <h2 id="install-guide-title" className="text-base font-semibold text-paper-900">
                  Install Chapter Connect
                </h2>
                <p className="text-xs text-paper-700">
                  Run fullscreen &amp; read offline like a native app.
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-paper-800">
              {ios ? (
                <div className="rounded-xl border border-paper-200 bg-white p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-paper-900">
                    <Share className="h-4 w-4 text-amber-700" />
                    iPhone / iPad (Safari)
                  </div>
                  <ol className="list-decimal space-y-1 pl-4 leading-relaxed text-paper-700">
                    <li>Tap the <strong>Share</strong> button in Safari’s toolbar.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> in the top-right corner.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-paper-200 bg-white p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-paper-900">
                      <Monitor className="h-4 w-4 text-amber-700" />
                      Desktop (Chrome / Edge / Brave)
                    </div>
                    <p className="leading-relaxed text-paper-700">
                      Click the <strong>Install icon</strong> (monitor with arrow) on the right side
                      of your browser’s address bar, or open menu <strong>⋮ → Cast, save, and
                      share → Install Chapter Connect</strong>.
                    </p>
                  </div>

                  <div className="rounded-xl border border-paper-200 bg-white p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-paper-900">
                      <Smartphone className="h-4 w-4 text-amber-700" />
                      Android / iOS Phone
                    </div>
                    <p className="leading-relaxed text-paper-700">
                      <strong>Android Chrome:</strong> Tap <strong>⋮ → Install app</strong> (or Add
                      to Home screen).
                      <br />
                      <strong>iPhone Safari:</strong> Tap <strong>Share → Add to Home Screen</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>

            <button
              onClick={() => setInstallGuideOpen(false)}
              className="mt-4 w-full rounded-xl bg-paper-900 py-2 text-xs font-semibold text-paper-50 hover:bg-paper-800"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  )
}
