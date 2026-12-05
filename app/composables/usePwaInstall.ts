interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISS_STORAGE_KEY = 'arz_pwa_install_dismissed'
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null
let listenersAttached = false

export const usePwaInstall = () => {
  const isStandalone = useState<boolean>('pwa-standalone', () => false)
  const isIosSafari = useState<boolean>('pwa-ios-safari', () => false)
  const canNativeInstall = useState<boolean>('pwa-can-install', () => false)
  const dismissed = useState<boolean>('pwa-dismissed', () => false)
  const isOnline = useState<boolean>('pwa-online', () => true)

  const showInstallBanner = computed(() =>
    !isStandalone.value &&
    !dismissed.value &&
    (canNativeInstall.value || isIosSafari.value)
  )

  const syncStandalone = () => {
    if (!import.meta.client) return
    const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches
    const iosStandalone = (navigator as any).standalone === true
    isStandalone.value = Boolean(standaloneMedia || iosStandalone)
  }

  const initPwaListeners = () => {
    if (!import.meta.client) return

    syncStandalone()
    isOnline.value = navigator.onLine
    dismissed.value = localStorage.getItem(DISMISS_STORAGE_KEY) === '1'

    const ua = navigator.userAgent || ''
    const isIos = /iPhone|iPad|iPod/i.test(ua)
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua)
    isIosSafari.value = isIos && isSafari && !isStandalone.value

    if (listenersAttached) return
    listenersAttached = true

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault()
      deferredInstallPrompt = event as BeforeInstallPromptEvent
      canNativeInstall.value = true
    })

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null
      canNativeInstall.value = false
      isStandalone.value = true
    })

    window.addEventListener('online', () => {
      isOnline.value = true
    })

    window.addEventListener('offline', () => {
      isOnline.value = false
    })
  }

  const triggerInstall = async () => {
    if (!deferredInstallPrompt) return
    await deferredInstallPrompt.prompt()
    const choice = await deferredInstallPrompt.userChoice
    if (choice.outcome === 'accepted') {
      deferredInstallPrompt = null
      canNativeInstall.value = false
    }
  }

  const dismissInstall = () => {
    dismissed.value = true
    if (import.meta.client) {
      localStorage.setItem(DISMISS_STORAGE_KEY, '1')
    }
  }

  return {
    isStandalone,
    isIosSafari,
    canNativeInstall,
    dismissed,
    isOnline,
    showInstallBanner,
    initPwaListeners,
    triggerInstall,
    dismissInstall,
  }
}
