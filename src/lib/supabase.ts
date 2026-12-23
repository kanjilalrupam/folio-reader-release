import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const supabasePublishableKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()
export const SUPABASE_BUCKET =
  ((import.meta.env.VITE_SUPABASE_BUCKET as string | undefined)?.trim()) || 'folio-books'

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey)

let client: SupabaseClient | null = null

export const supabase: SupabaseClient | null =
  isSupabaseConfigured && supabaseUrl && supabasePublishableKey
    ? (client = createClient(supabaseUrl, supabasePublishableKey, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      }))
    : null

export function getSupabaseUrl(): string {
  return supabaseUrl || ''
}

export function getSupabaseKey(): string {
  return supabasePublishableKey || ''
}

/**
 * Translates common Supabase Auth error messages into friendly user-facing copy.
 */
export function formatAuthError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : ''
  const lower = raw.toLowerCase()
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please try again.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Please verify your email address using the link we sent you before signing in.'
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'An account with this email already exists. Try signing in instead.'
  }
  if (lower.includes('password should be at least')) {
    return 'Please choose a stronger password (at least 6 characters).'
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.'
  }
  if (lower.includes('provider is not enabled')) {
    return 'This sign-in method isn’t enabled yet. Try email/password or ask the admin to enable Google OAuth.'
  }
  return raw || 'Authentication failed. Please try again.'
}

/**
 * Lightweight client analytics stub (no third-party tracking scripts required).
 */
export function trackEvent(
  _eventName: string,
  _params?: Record<string, string | number | boolean>
): void {
  // Hook point for future privacy-respecting analytics.
}

export { client }
