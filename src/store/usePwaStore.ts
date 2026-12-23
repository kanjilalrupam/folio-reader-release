import { create } from 'zustand'

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

interface PwaState {
  deferredPrompt: BeforeInstallPromptEvent | null
  isInstalled: boolean
  installGuideOpen: boolean
  bannerDismissed: boolean

  setDeferredPrompt: (event: BeforeInstallPromptEvent | null) => void
  setIsInstalled: (installed: boolean) => void
  setInstallGuideOpen: (open: boolean) => void
  setBannerDismissed: (dismissed: boolean) => void
  triggerInstall: () => Promise<'prompted' | 'guide' | 'installed'>
}

export const usePwaStore = create<PwaState>((set, get) => ({
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  installGuideOpen: false,
  bannerDismissed: false,

  setDeferredPrompt: (deferredPrompt) => set({ deferredPrompt }),
  setIsInstalled: (isInstalled) => set({ isInstalled }),
  setInstallGuideOpen: (installGuideOpen) => set({ installGuideOpen }),
  setBannerDismissed: (bannerDismissed) => set({ bannerDismissed }),

  triggerInstall: async () => {
    const { deferredPrompt, isInstalled } = get()
    if (isInstalled) return 'installed'

    if (deferredPrompt) {
      await deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice
      set({ deferredPrompt: null })
      if (choice.outcome === 'accepted') {
        set({ isInstalled: true, bannerDismissed: true })
      }
      return 'prompted'
    }

    set({ installGuideOpen: true })
    return 'guide'
  },
}))
