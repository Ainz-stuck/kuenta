'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/src/lib/supabase/client'

export interface AuthFormProps {
  mode: 'login' | 'signup'
}

type AuthStatus = 'idle' | 'submitting' | 'error' | 'confirmation'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateEmail(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) {
    return 'Enter your email address.'
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'Enter a valid email address (for example, you@example.com).'
  }
  return null
}

function validatePassword(value: string, isSignup: boolean): string | null {
  if (!value) {
    return 'Enter your password.'
  }
  if (isSignup && value.length < 8) {
    return 'Password must be at least 8 characters.'
  }
  return null
}

function formatAuthError(message: string | undefined, mode: 'login' | 'signup'): string {
  const normalized = (message ?? '').toLowerCase()

  if (normalized.includes('invalid login credentials')) {
    return 'Email or password is incorrect. Check both fields and try again.'
  }

  if (normalized.includes('email not confirmed')) {
    return 'Your email address is not confirmed yet. Open the verification link in your inbox, then sign in again.'
  }

  if (
    normalized.includes('user already registered') ||
    normalized.includes('already been registered')
  ) {
    return 'This email is already registered with Kuenta. Sign in instead, or enter a different email address.'
  }

  if (
    normalized.includes('password should be at least') ||
    normalized.includes('weak password')
  ) {
    return 'Password must be at least 8 characters. Enter a longer password and try again.'
  }

  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many attempts right now. Wait a moment, then try again.'
  }

  if (
    normalized.includes('failed to fetch') ||
    normalized.includes('network') ||
    normalized.includes('missing next_public_supabase')
  ) {
    return 'Unable to reach the authentication service. Check your connection and try again.'
  }

  if (message && message.trim().length > 0) {
    const trimmed = message.trim().replace(/\.+$/, '')
    return `${trimmed}. Check your details and try again.`
  }

  return mode === 'login'
    ? 'Could not sign you in. Check your email and password and try again.'
    : 'Could not complete sign up. Check your details and try again.'
}

export function AuthForm({ mode }: AuthFormProps) {
  const isSignup = mode === 'signup'
  const router = useRouter()

  const emailId = useId()
  const emailErrorId = useId()
  const passwordId = useId()
  const passwordErrorId = useId()
  const passwordHintId = useId()
  const errorId = useId()

  const emailInputRef = useRef<HTMLInputElement>(null)
  const passwordInputRef = useRef<HTMLInputElement>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [status, setStatus] = useState<AuthStatus>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [confirmedEmail, setConfirmedEmail] = useState<string>('')

  const isSubmitting = status === 'submitting'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) return

    const trimmedEmail = email.trim()
    const nextEmailError = validateEmail(email)
    const nextPasswordError = validatePassword(password, isSignup)

    if (nextEmailError || nextPasswordError) {
      setEmailError(nextEmailError)
      setPasswordError(nextPasswordError)
      setErrorMessage(null)
      setStatus('idle')

      if (nextEmailError) {
        emailInputRef.current?.focus()
      } else if (nextPasswordError) {
        passwordInputRef.current?.focus()
      }
      return
    }

    setEmailError(null)
    setPasswordError(null)
    setStatus('submitting')
    setErrorMessage(null)

    try {
      const supabase = createClient()

      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        })

        if (error) {
          setStatus('error')
          setErrorMessage(formatAuthError(error.message, 'signup'))
          return
        }

        if (data.session) {
          router.push('/dashboard')
          router.refresh()
          return
        }

        setConfirmedEmail(trimmedEmail)
        setStatus('confirmation')
        setPassword('')
        return
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      })

      if (error) {
        setStatus('error')
        setErrorMessage(formatAuthError(error.message, 'login'))
        return
      }

      router.push('/dashboard')
      router.refresh()
    } catch (err) {
      const message = err instanceof Error ? err.message : undefined
      setStatus('error')
      setErrorMessage(formatAuthError(message, mode))
    }
  }

  if (status === 'confirmation') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="border-t border-zinc-200 pt-6"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-emerald-200 bg-emerald-50 text-emerald-900">
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
          <div className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950">
              Confirm your email
            </h2>
            <p className="text-sm leading-6 text-zinc-600">
              We sent a verification link to{' '}
              <span className="font-medium text-zinc-950">{confirmedEmail}</span>.
              Open the link in your inbox, then return to sign in to Kuenta.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 border-t border-zinc-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/login"
            className="inline-flex h-11 items-center justify-center rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            Go to sign in
          </Link>
          <button
            type="button"
            onClick={() => {
              setStatus('idle')
              setErrorMessage(null)
              setEmailError(null)
              setPasswordError(null)
              setConfirmedEmail('')
              setEmail('')
              requestAnimationFrame(() => {
                emailInputRef.current?.focus()
              })
            }}
            className="inline-flex h-11 items-center justify-center rounded-sm border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-950 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            Use a different email
          </button>
        </div>
      </div>
    )
  }

  const hasFormError = status === 'error' && Boolean(errorMessage)
  const emailDescribedBy =
    [emailError ? emailErrorId : null, hasFormError ? errorId : null]
      .filter(Boolean)
      .join(' ') || undefined
  const passwordDescribedBy =
    [
      passwordError ? passwordErrorId : isSignup ? passwordHintId : null,
      hasFormError ? errorId : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-5"
      aria-busy={isSubmitting}
    >
      {hasFormError ? (
        <div
          id={errorId}
          role="alert"
          className="flex items-start gap-2.5 rounded-sm border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5 text-red-900"
        >
          <svg
            className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" x2="12" y1="8" y2="12" />
            <line x1="12" x2="12.01" y1="16" y2="16" />
          </svg>
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor={emailId}
          className="block text-sm font-medium text-zinc-950"
        >
          Email address
        </label>
        <input
          ref={emailInputRef}
          id={emailId}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          disabled={isSubmitting}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            if (emailError) {
              setEmailError(null)
            }
            if (status === 'error') {
              setStatus('idle')
              setErrorMessage(null)
            }
          }}
          placeholder="you@example.com"
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailDescribedBy}
          className={`block h-11 w-full rounded-sm border bg-white px-3 text-base text-zinc-950 placeholder:text-zinc-500 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:text-zinc-600 sm:text-sm ${
            emailError
              ? 'border-red-600 hover:border-red-700'
              : 'border-zinc-300 hover:border-zinc-400'
          }`}
        />
        {emailError ? (
          <p
            id={emailErrorId}
            role="alert"
            className="text-xs font-medium leading-5 text-red-700"
          >
            {emailError}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={passwordId}
          className="block text-sm font-medium text-zinc-950"
        >
          Password
        </label>

        <div className="relative">
          <input
            ref={passwordInputRef}
            id={passwordId}
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            required
            minLength={isSignup ? 8 : undefined}
            disabled={isSubmitting}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              if (passwordError) {
                setPasswordError(null)
              }
              if (status === 'error') {
                setStatus('idle')
                setErrorMessage(null)
              }
            }}
            placeholder={isSignup ? 'Minimum 8 characters' : 'Enter your password'}
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={passwordDescribedBy}
            className={`block h-11 w-full rounded-sm border bg-white pl-3 pr-24 text-base text-zinc-950 placeholder:text-zinc-500 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:text-zinc-600 sm:text-sm ${
              passwordError
                ? 'border-red-600 hover:border-red-700'
                : 'border-zinc-300 hover:border-zinc-400'
            }`}
          />

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setShowPassword((prev) => !prev)}
            aria-pressed={showPassword}
            aria-controls={passwordId}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute inset-y-1 right-1 inline-flex min-w-16 items-center justify-center gap-1.5 rounded-sm px-2.5 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {showPassword ? (
              <>
                <svg
                  className="h-3.5 w-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
                  <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
                  <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
                  <path d="m2 2 20 20" />
                </svg>
                <span>Hide</span>
              </>
            ) : (
              <>
                <svg
                  className="h-3.5 w-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span>Show</span>
              </>
            )}
          </button>
        </div>

        {passwordError ? (
          <p
            id={passwordErrorId}
            role="alert"
            className="text-xs font-medium leading-5 text-red-700"
          >
            {passwordError}
          </p>
        ) : isSignup ? (
          <p id={passwordHintId} className="text-xs leading-5 text-zinc-600">
            Use at least 8 characters.
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-emerald-900/70"
      >
        {isSubmitting ? (
          <>
            <svg
              className="h-4 w-4 animate-spin motion-reduce:animate-none"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </svg>
            <span>{isSignup ? 'Signing up…' : 'Signing in…'}</span>
          </>
        ) : (
          <span>{isSignup ? 'Sign up' : 'Sign in'}</span>
        )}
      </button>

      <div className="border-t border-zinc-200 pt-5 text-sm text-zinc-600">
        {isSignup ? (
          <p>
            Already registered?{' '}
            <Link
              href="/login"
              className="font-medium text-emerald-900 underline decoration-emerald-900/40 underline-offset-4 transition-colors duration-150 hover:text-emerald-800 hover:decoration-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 rounded-sm"
            >
              Sign in
            </Link>
          </p>
        ) : (
          <p>
            New to Kuenta?{' '}
            <Link
              href="/signup"
              className="font-medium text-emerald-900 underline decoration-emerald-900/40 underline-offset-4 transition-colors duration-150 hover:text-emerald-800 hover:decoration-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 rounded-sm"
            >
              Sign up
            </Link>
          </p>
        )}
      </div>
    </form>
  )
}
