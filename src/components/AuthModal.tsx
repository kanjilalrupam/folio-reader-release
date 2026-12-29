import { useState } from 'react'
import { Cloud, Mail, Lock, User, X, HardDrive } from 'lucide-react'
import { formatAuthError, isSupabaseConfigured, supabase, trackEvent } from '../lib/supabase'
import { GUEST_USER, useAppStore } from '../store/useAppStore'

export function AuthModal() {
  const open = useAppStore((s) => s.authModalOpen)
  const setOpen = useAppStore((s) => s.setAuthModalOpen)
  const setUser = useAppStore((s) => s.setUser)
  const addToast = useAppStore((s) => s.addToast)

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const handleGoogle = async () => {
    if (!supabase) return
    setBusy(true)
    setError(null)
    try {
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

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    try {
      if (mode === 'reset') {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        })
        if (resetErr) throw resetErr
        addToast({ text: 'Password reset email sent.', type: 'success' })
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
        setOpen(false)
        addToast({
          text: data.session
            ? 'Account created! Cloud library & history active.'
            : 'Check your email to confirm your account, then sign in.',
          type: 'success',
        })
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInErr) throw signInErr
        trackEvent('login', { method: 'password' })
        setOpen(false)
        addToast({ text: 'Welcome back! Syncing your library…', type: 'success' })
      }
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-paper-200 bg-paper-50 p-6 shadow-2xl">
        <button
          onClick={() => setOpen(false)}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-paper-700 hover:bg-paper-100"
          aria-label="Close sign in dialog"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-paper-900 text-amber-400">
            <Cloud className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-paper-900">
              {mode === 'signup'
                ? 'Create Cloud Account'
                : mode === 'reset'
                  ? 'Reset Password'
                  : 'Sync Across Devices'}
            </h2>
            <p className="text-xs text-paper-700">Upload once and read anywhere.</p>
          </div>
        </div>

        {!isSupabaseConfigured ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-300/70 bg-amber-50 p-4 text-sm text-amber-950">
              <p className="font-medium">Cloud sign-in unavailable</p>
              <p className="mt-1 text-xs leading-relaxed text-amber-900/90">
                The cloud backend is not connected on this deployment yet. You can continue using
                offline preview mode right now.
              </p>
            </div>
            <button
              onClick={() => {
                setUser(GUEST_USER)
                setOpen(false)
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-paper-900 px-4 py-2.5 text-sm font-medium text-paper-50 transition hover:bg-paper-800"
            >
              <HardDrive className="h-4 w-4" />
              Continue Offline Preview
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {mode !== 'reset' && (
              <>
                <button
                  onClick={() => void handleGoogle()}
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-paper-300 bg-white px-4 py-2.5 text-sm font-medium text-paper-900 shadow-sm transition hover:bg-paper-100 disabled:opacity-60"
                >
                  Continue with Google
                </button>
                <p className="-mt-2 px-1 text-center text-xs leading-relaxed text-paper-700/75">
                  Google shares your name, email address, and profile picture with Chapter Connect to sign you in.
                  Google Drive access is optional and requested separately.
                </p>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-paper-200" />
                  <span className="mx-3 text-[11px] uppercase tracking-wider text-paper-700/70">
                    or email
                  </span>
                  <div className="flex-grow border-t border-paper-200" />
                </div>
              </>
            )}

            <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
              {mode === 'signup' && (
                <div className="relative">
                  <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-700/60" />
                  <input
                    type="text"
                    required
                    placeholder="Display name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-paper-300 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-700/60" />
                <input
                  type="email"
                  required
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-paper-300 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              {mode !== 'reset' && (
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-700/60" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Password (min 6 chars)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-paper-300 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              )}

              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-paper-900 px-4 py-2.5 text-sm font-medium text-paper-50 transition hover:bg-paper-800 disabled:opacity-60"
              >
                {busy
                  ? 'Please wait…'
                  : mode === 'signup'
                    ? 'Create Account'
                    : mode === 'reset'
                      ? 'Send Reset Link'
                      : 'Sign In'}
              </button>
            </form>

            <div className="flex items-center justify-between text-xs text-paper-700">
              {mode === 'signin' ? (
                <>
                  <button
                    onClick={() => setMode('signup')}
                    className="font-medium hover:text-amber-700"
                  >
                    Create account
                  </button>
                  <button onClick={() => setMode('reset')} className="hover:text-amber-700">
                    Forgot password?
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setMode('signin')}
                  className="font-medium hover:text-amber-700"
                >
                  Back to sign in
                </button>
              )}
            </div>

            <button
              onClick={() => {
                setUser(null)
                setOpen(false)
              }}
              className="w-full text-center text-[11px] font-medium text-paper-700 hover:text-paper-900 hover:underline"
            >
              Back to welcome page
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
