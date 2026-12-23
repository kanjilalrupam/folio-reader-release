import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  type Auth,
} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent as firebaseLogEvent,
  type Analytics,
} from 'firebase/analytics'
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check'
import { getPerformance, type FirebasePerformance } from 'firebase/performance'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}

export const isFirebaseConfigured = Boolean(
  config.apiKey && config.projectId && config.appId
)

export const useEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true'
const recaptchaSiteKey = import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY as string | undefined

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null
let googleProvider: GoogleAuthProvider | null = null
let analytics: Analytics | null = null
let appCheck: AppCheck | null = null
let perf: FirebasePerformance | null = null

export interface FirebaseServiceStatus {
  configured: boolean
  emulators: boolean
  auth: boolean
  firestore: boolean
  analytics: boolean
  appCheck: boolean
  performance: boolean
  projectId: string | null
}

if (isFirebaseConfigured) {
  app = initializeApp(config)

  // Optional App Check (recommended in production when reCAPTCHA v3 key is provided)
  if (typeof window !== 'undefined' && recaptchaSiteKey && !useEmulators) {
    try {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(recaptchaSiteKey),
        isTokenAutoRefreshEnabled: true,
      })
    } catch {
      appCheck = null
    }
  }

  auth = getAuth(app)
  googleProvider = new GoogleAuthProvider()
  googleProvider.setCustomParameters({ prompt: 'select_account' })

  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  })

  if (useEmulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }

  // Safe browser-only Analytics (skipped cleanly when ad-blocked or unsupported)
  if (typeof window !== 'undefined' && config.measurementId && !useEmulators) {
    void isAnalyticsSupported()
      .then((ok) => {
        if (ok && app) {
          analytics = getAnalytics(app)
        }
      })
      .catch(() => undefined)
  }

  // Safe browser-only Performance Monitoring (production only)
  if (typeof window !== 'undefined' && import.meta.env.PROD && !useEmulators) {
    try {
      perf = getPerformance(app)
    } catch {
      perf = null
    }
  }
}

export function trackEvent(
  eventName:
    | 'login'
    | 'sign_up'
    | 'logout'
    | 'book_uploaded'
    | 'book_opened'
    | 'book_deleted'
    | 'highlight_created'
    | 'bookmark_toggled'
    | 'notes_exported',
  params?: Record<string, string | number | boolean>
): void {
  if (!analytics) return
  try {
    firebaseLogEvent(analytics, eventName as string, params)
  } catch {
    // ignore analytics failures
  }
}

export function getFirebaseServiceStatus(): FirebaseServiceStatus {
  return {
    configured: isFirebaseConfigured,
    emulators: useEmulators,
    auth: Boolean(auth),
    firestore: Boolean(db),
    analytics: Boolean(analytics || (isFirebaseConfigured && config.measurementId && !useEmulators)),
    appCheck: Boolean(appCheck),
    performance: Boolean(perf),
    projectId: isFirebaseConfigured ? config.projectId : null,
  }
}

/**
 * Translates common Firebase Auth error codes into friendly human messages.
 */
export function formatAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : ''
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support for help.'
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please try again.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.'
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).'
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.'
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before finishing.'
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Allow popups for this site and retry.'
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.'
    case 'auth/requires-recent-login':
      return 'Please sign out and sign back in to complete this sensitive action.'
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.'
  }
}

export { app, auth, db, googleProvider }
