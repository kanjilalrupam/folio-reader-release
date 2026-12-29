import { useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Cloud,
  Download,
  HardDrive,
  Highlighter,
  History,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  UploadCloud,
  User,
  WifiOff,
  CheckCircle2,
} from 'lucide-react'
import { formatAuthError, isSupabaseConfigured, supabase, trackEvent } from '../lib/supabase'
import { GUEST_USER, useAppStore } from '../store/useAppStore'
import { usePwaStore } from '../store/usePwaStore'

type AuthMode = 'signin' | 'signup' | 'reset'

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

export function LandingPage() {
  const setUser = useAppStore((s) => s.setUser)
  const addToast = useAppStore((s) => s.addToast)
  const isInstalled = usePwaStore((s) => s.isInstalled)
  const triggerInstall = usePwaStore((s) => s.triggerInstall)

  const [mode, setMode] = useState<AuthMode>('signup')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const focusAuthCard = (nextMode: AuthMode) => {
    setMode(nextMode)
    setError(null)
    setInfo(null)
    document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const handleGoogle = async () => {
    if (!supabase) {
      setError('Cloud sign-in is temporarily unavailable. You can preview in offline mode below.')
      return
    }
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      // Clean basic Google Sign-In (email + profile only).
      // Google Drive scope (`drive.file`) is requested only when the user opts in inside Settings.
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: { prompt: 'select_account' },
        },
      })
      if (oauthErr) throw oauthErr
      trackEvent('login', { method: 'google' })
    } catch (err) {
      setError(formatAuthError(err))
      setBusy(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) {
      setError('Cloud sign-in is temporarily unavailable. You can preview in offline mode below.')
      return
    }
    setBusy(true)
    setError(null)
    setInfo(null)

    try {
      if (mode === 'reset') {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        })
        if (resetErr) throw resetErr
        setInfo('Password reset link sent. Check your inbox.')
        setMode('signin')
      } else if (mode === 'signup') {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: window.location.origin,
          },
        })
        if (signUpErr) throw signUpErr
        trackEvent('sign_up', { method: 'password' })
        if (data.session) {
          addToast({ text: 'Account created! Your cloud library is ready.', type: 'success' })
        } else {
          setInfo('Check your email to confirm your account, then sign in.')
          setMode('signin')
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInErr) throw signInErr
        trackEvent('login', { method: 'password' })
        addToast({ text: 'Signed in — syncing your books & history.', type: 'success' })
      }
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  const enterGuestPreview = (tab: 'library' | 'store') => {
    useAppStore.getState().setActiveTab(tab)
    setUser(GUEST_USER)
    window.scrollTo(0, 0)
    if (tab === 'library') addToast({ text: 'Opened offline guest mode (local browser only).', type: 'info' })
  }

  const features = [
    {
      icon: UploadCloud,
      title: 'Upload once, read anywhere',
      desc: 'Drop an EPUB or PDF into your cloud library. It appears automatically on your phone, tablet, and laptop.',
    },
    {
      icon: BookOpen,
      title: 'Feels like a real book',
      desc: 'Smooth 3D page-flip physics for touch swipe and desktop edges, plus Light, Sepia, Dark, and OLED themes with custom typography.',
    },
    {
      icon: WifiOff,
      title: 'Offline-first PWA',
      desc: 'Install straight from your browser. Books cache once in IndexedDB for instant opens on flights, trains, and spotty Wi-Fi.',
    },
    {
      icon: History,
      title: 'Reading history & resume',
      desc: 'Track every session across devices with chapter, progress percentage, and device labels so you always pick up seamlessly.',
    },
    {
      icon: Highlighter,
      title: 'Highlights & portable notes',
      desc: 'Save color-coded highlights and notes synced in real time. Export everything as clean Markdown or JSON in one click.',
    },
    {
      icon: ShieldCheck,
      title: 'Private by design',
      desc: 'Strict Row-Level Security keeps your private uploads, reading progress, highlights, and history strictly yours.',
    },
  ]

  return (
    <div className="min-h-screen bg-paper-50 text-paper-900">
      {/* Subtle warm ambient header backdrop */}
      <header className="safe-top sticky top-0 z-30 border-b border-paper-200/70 bg-paper-50/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-paper-900 text-amber-400 shadow-sm">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold leading-none tracking-tight">Chapter Connect</div>
              <div className="mt-0.5 text-[10px] font-medium uppercase tracking-widest text-paper-700/75">
                Cloud Reader
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-xs font-medium text-paper-700 md:flex">
            <a href="#features" className="hover:text-paper-900">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-paper-900">
              How it works
            </a>
            <a href="#security" className="hover:text-paper-900">
              Privacy &amp; Sync
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {!isInstalled && (
              <button
                onClick={() => void triggerInstall()}
                className="inline-flex items-center gap-1 rounded-xl border border-paper-300 bg-white px-2.5 py-2 text-xs font-medium text-paper-800 transition hover:bg-paper-100"
                title="Install Chapter Connect app"
              >
                <Download className="h-3.5 w-3.5 text-amber-700" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}
            <button
              onClick={() => focusAuthCard('signin')}
              className="rounded-xl px-3 py-2 text-xs font-medium text-paper-800 transition hover:bg-paper-100"
            >
              Sign in
            </button>
            <button
              onClick={() => focusAuthCard('signup')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-paper-900 px-3.5 py-2 text-xs font-semibold text-paper-50 shadow-sm transition hover:bg-paper-800"
            >
              Get started
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero + Integrated Auth Panel */}
      <section className="relative overflow-hidden border-b border-paper-200/70">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-amber-300/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-amber-200/25 blur-3xl"
        />

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-20">
          {/* Editorial Pitch + Open Book Mockup */}
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/70 bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-900">
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              Cloud Sync &amp; Offline Reading PWA
            </div>

            <h1 className="mt-5 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-paper-900 sm:text-5xl lg:text-6xl">
              Your personal library, <span className="italic text-amber-800">everywhere</span> you
              read.
            </h1>

            <p className="mt-5 max-w-xl text-sm leading-relaxed text-paper-700 sm:text-base">
              Upload your EPUB and PDF books once, and access them seamlessly from any phone,
              tablet, or laptop. Built with realistic 3D page turns, synced reading history, and
              offline caching that keeps working without Wi-Fi.
            </p>

            <button
              onClick={() => enterGuestPreview('store')}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-paper-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-paper-800"
            >
              <Store className="h-4 w-4 text-amber-300" />
              Browse free books
              <ArrowRight className="h-4 w-4" />
            </button>

            {/* Open Book Showcase Card */}
            <div className="mt-8 hidden max-w-xl sm:block">
              <div className="relative grid grid-cols-2 overflow-hidden rounded-2xl border border-paper-300/80 bg-[#f6efe2] shadow-[0_22px_50px_-20px_rgba(45,32,16,0.35)]">
                {/* Center spine crease */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-1/2 top-0 w-10 -translate-x-1/2"
                  style={{
                    background:
                      'linear-gradient(to right, transparent, rgba(55,36,16,0.18) 48%, rgba(255,255,255,0.55) 50%, rgba(55,36,16,0.18) 52%, transparent)',
                  }}
                />
                <div className="border-r border-paper-200/60 p-6">
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-800/80">
                    Chapter IV
                  </div>
                  <h3 className="mt-1 font-serif text-base font-semibold text-paper-900">
                    Quiet Hours
                  </h3>
                  <p className="mt-2.5 font-serif text-[12px] leading-relaxed text-paper-800/90">
                    Reading on a screen should feel calm and tactile—warm paper tones, generous
                    margins, and a page turn that honors the rhythm of every sentence.
                  </p>
                </div>
                <div className="relative p-6">
                  <div className="flex items-center justify-between text-[10px] text-paper-700/80">
                    <span>Synced across 3 devices</span>
                    <span className="font-semibold text-amber-800">64%</span>
                  </div>
                  <p className="mt-3 rounded-lg bg-amber-200/45 px-2.5 py-2 font-serif text-[12px] italic leading-relaxed text-paper-900">
                    “A room without books is like a body without a soul.”
                  </p>
                  <div className="mt-3 flex items-center gap-2 text-[10px] text-paper-700/80">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Saved offline · 12 highlights exported</span>
                  </div>
                  {/* Subtle decorative bottom-right corner curl */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 right-0 h-8 w-8 rounded-tl-md"
                    style={{
                      background:
                        'linear-gradient(225deg, #fffdf9 0%, #ede2cc 46%, rgba(80,55,25,0.22) 52%, transparent 54%)',
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-4 text-xs text-paper-700">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-amber-700" />
                Phone, tablet &amp; desktop
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Cloud className="h-4 w-4 text-amber-700" />
                Cloud Storage &amp; Sync
              </span>
              <span className="inline-flex items-center gap-1.5">
                <WifiOff className="h-4 w-4 text-amber-700" />
                Works 100% offline
              </span>
            </div>
          </div>

          {/* Integrated Sign In / Sign Up Card */}
          <div id="auth-panel" className="lg:col-span-5">
            <div className="mx-auto max-w-md rounded-3xl border border-paper-200 bg-white p-6 shadow-xl sm:p-7">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-paper-900">
                    {mode === 'signup'
                      ? 'Create your account'
                      : mode === 'reset'
                        ? 'Reset password'
                        : 'Welcome back'}
                  </h2>
                  <p className="mt-0.5 text-xs text-paper-700">
                    {mode === 'signup'
                      ? 'Start syncing your books & history in seconds.'
                      : mode === 'reset'
                        ? 'We’ll email you a secure reset link.'
                        : 'Sign in to access your uploaded library.'}
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-paper-900 text-amber-400">
                  <Cloud className="h-5 w-5" />
                </div>
              </div>

              {mode !== 'reset' && (
                <div className="mb-4 grid grid-cols-2 rounded-xl bg-paper-100 p-1 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup')
                      setError(null)
                      setInfo(null)
                    }}
                    className={`rounded-lg py-1.5 transition ${
                      mode === 'signup'
                        ? 'bg-white text-paper-900 shadow-sm'
                        : 'text-paper-700 hover:text-paper-900'
                    }`}
                  >
                    Sign up
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin')
                      setError(null)
                      setInfo(null)
                    }}
                    className={`rounded-lg py-1.5 transition ${
                      mode === 'signin'
                        ? 'bg-white text-paper-900 shadow-sm'
                        : 'text-paper-700 hover:text-paper-900'
                    }`}
                  >
                    Sign in
                  </button>
                </div>
              )}

              <div className="space-y-4">
                {mode !== 'reset' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleGoogle()}
                      disabled={busy}
                      className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-paper-300 bg-white px-4 py-2.5 text-sm font-medium text-paper-900 shadow-sm transition hover:bg-paper-50 disabled:opacity-60"
                    >
                      <GoogleIcon />
                      Continue with Google
                    </button>
                    <p className="-mt-2 px-1 text-center text-xs leading-relaxed text-paper-700/75">
                      Google shares your name, email address, and profile picture with Chapter Connect to sign you in.
                      Google Drive access is optional and requested separately.
                    </p>

                    <div className="relative flex items-center py-0.5">
                      <div className="flex-grow border-t border-paper-200" />
                      <span className="mx-3 text-[10px] font-medium uppercase tracking-widest text-paper-700/70">
                        or with email
                      </span>
                      <div className="flex-grow border-t border-paper-200" />
                    </div>
                  </>
                )}

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                  {mode === 'signup' && (
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-700/60" />
                      <input
                        type="text"
                        required
                        placeholder="Full name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoComplete="name"
                        className="w-full rounded-xl border border-paper-300 bg-paper-50/40 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-amber-600 focus:bg-white focus:ring-2 focus:ring-amber-500/20"
                      />
                    </div>
                  )}

                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-700/60" />
                    <input
                      type="email"
                      required
                      placeholder="Email address"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      className="w-full rounded-xl border border-paper-300 bg-paper-50/40 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-amber-600 focus:bg-white focus:ring-2 focus:ring-amber-500/20"
                    />
                  </div>

                  {mode !== 'reset' && (
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-700/60" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="Password (min. 6 characters)"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        className="w-full rounded-xl border border-paper-300 bg-paper-50/40 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-amber-600 focus:bg-white focus:ring-2 focus:ring-amber-500/20"
                      />
                    </div>
                  )}

                  {error && (
                    <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
                  )}
                  {info && (
                    <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                      {info}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-paper-900 px-4 py-2.5 text-sm font-semibold text-paper-50 shadow-sm transition hover:bg-paper-800 disabled:opacity-60"
                  >
                    {busy
                      ? 'Please wait…'
                      : mode === 'signup'
                        ? 'Create Free Account'
                        : mode === 'reset'
                          ? 'Send Reset Link'
                          : 'Sign In to Library'}
                    {!busy && <ArrowRight className="h-4 w-4" />}
                  </button>
                </form>

                <div className="flex items-center justify-between text-xs text-paper-700">
                  {mode === 'signin' ? (
                    <button
                      type="button"
                      onClick={() => setMode('reset')}
                      className="hover:text-amber-800"
                    >
                      Forgot password?
                    </button>
                  ) : mode === 'reset' ? (
                    <button
                      type="button"
                      onClick={() => setMode('signin')}
                      className="font-medium hover:text-amber-800"
                    >
                      Back to sign in
                    </button>
                  ) : (
                    <span className="text-[11px] text-paper-700/75">
                      Free personal cloud sync
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => enterGuestPreview('library')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-paper-700 underline-offset-2 hover:text-paper-900 hover:underline"
                  >
                    <HardDrive className="h-3 w-3" />
                    Offline preview
                  </button>
                </div>

                {!isSupabaseConfigured && (
                  <p className="text-center text-[10px] text-paper-700/65">
                    Cloud authentication service is not yet active on this deployment.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-serif text-3xl font-semibold tracking-tight text-paper-900">
            Everything you expect from a great e-reader
          </h2>
          <p className="mt-3 text-sm text-paper-700">
            Crafted around the best features of modern readers—without bloat, ads, or lock-in.
          </p>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => {
            const Icon = f.icon
            return (
              <div
                key={f.title}
                className="rounded-2xl border border-paper-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-paper-900">{f.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-paper-700">{f.desc}</p>
              </div>
            )
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-y border-paper-200/80 bg-paper-100/60">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-paper-900">
              How it works
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Sign in with Google or Email',
                desc: 'Your private cloud shelf is ready automatically with strict Row-Level Security.',
              },
              {
                step: '02',
                title: 'Upload EPUB or PDF once',
                desc: 'Metadata and covers extract right in your browser, then sync securely to Cloud Storage.',
              },
              {
                step: '03',
                title: 'Open & resume on any device',
                desc: 'Read offline with IndexedDB caching. Your exact page, highlights, and history follow you.',
              },
            ].map((item) => (
              <div key={item.step} className="rounded-2xl border border-paper-200 bg-white p-6">
                <div className="font-serif text-2xl font-semibold text-amber-700">{item.step}</div>
                <h3 className="mt-2 text-sm font-semibold text-paper-900">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-paper-700">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & Footer */}
      <section id="security" className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
        <div className="flex flex-col items-center justify-between gap-6 rounded-3xl bg-paper-900 px-8 py-10 text-center text-paper-50 sm:flex-row sm:text-left">
          <div className="max-w-lg">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
              <ShieldCheck className="h-4 w-4" />
              Protected by Row-Level Security
            </div>
            <h3 className="mt-2 font-serif text-2xl font-semibold">
              Your books belong to you—never locked away.
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-paper-200">
              Every book file, cover, highlight, and reading session is protected by strict
              authenticated database and storage policies, plus one-click Markdown/JSON exports.
            </p>
          </div>
          <button
            onClick={() => focusAuthCard('signup')}
            className="inline-flex flex-shrink-0 items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-paper-950 transition hover:bg-amber-400"
          >
            Start reading free
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      <footer className="safe-bottom border-t border-paper-200/80 py-6 text-center text-xs text-paper-700/80">
        Folio Reader — Offline-First Cloud Ebook PWA
      </footer>
    </div>
  )
}
