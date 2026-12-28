'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { BrandMark } from '@/src/components/ui/FinanceChrome';
import { createClient } from '@/src/lib/supabase/client';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatResetRequestError(message: string | undefined): string {
  const normalized = (message ?? '').toLowerCase();
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many reset requests right now. Wait a moment and try again.';
  }
  if (
    normalized.includes('failed to fetch') ||
    normalized.includes('network') ||
    normalized.includes('missing next_public_supabase')
  ) {
    return 'Unable to reach the authentication service. Check your connection and try again.';
  }
  return 'Could not send a password reset email right now. Check your email address and try again.';
}

export default function ForgotPasswordPage() {
  const emailId = useId();
  const emailErrorId = useId();
  const emailInputRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'sent'>('idle');
  const [sentEmail, setSentEmail] = useState('');

  const isSubmitting = status === 'submitting';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError('Enter your email address.');
      setFormError(null);
      emailInputRef.current?.focus();
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setEmailError('Enter a valid email address (for example, you@example.com).');
      setFormError(null);
      emailInputRef.current?.focus();
      return;
    }

    setEmailError(null);
    setFormError(null);
    setStatus('submitting');

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });

      if (error) {
        setStatus('idle');
        setFormError(formatResetRequestError(error.message));
        return;
      }

      setSentEmail(trimmed);
      setStatus('sent');
    } catch (err) {
      const message = err instanceof Error ? err.message : undefined;
      setStatus('idle');
      setFormError(formatResetRequestError(message));
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white font-sans text-zinc-950">
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-sm text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <BrandMark />
            <span>Kuenta</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-16">
        <div className="w-full space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Reset your password
            </h1>
            <p className="text-sm leading-6 text-zinc-600">
              Enter your account email and we will send a link to choose a new
              password.
            </p>
          </div>

          {status === 'sent' ? (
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
                    Check your inbox
                  </h2>
                  <p className="text-sm leading-6 text-zinc-600">
                    If an account exists for{' '}
                    <span className="font-medium text-zinc-950">
                      {sentEmail}
                    </span>
                    , we sent a password reset link. Open the link to set a new
                    password.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-3 border-t border-zinc-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center justify-center rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Back to sign in
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setStatus('idle');
                    setSentEmail('');
                    setFormError(null);
                    setEmailError(null);
                    requestAnimationFrame(() => {
                      emailInputRef.current?.focus();
                    });
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-sm border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-950 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Use another email
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              noValidate
              aria-busy={isSubmitting}
              className="space-y-5"
            >
              {formError ? (
                <div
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
                  <span>{formError}</span>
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
                    setEmail(event.target.value);
                    if (emailError) setEmailError(null);
                    if (formError) setFormError(null);
                  }}
                  placeholder="you@example.com"
                  aria-invalid={emailError ? true : undefined}
                  aria-describedby={emailError ? emailErrorId : undefined}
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

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-emerald-900/70"
              >
                {isSubmitting ? 'Sending reset link…' : 'Send reset link'}
              </button>

              <div className="border-t border-zinc-200 pt-5 text-sm text-zinc-600">
                <p>
                  Remembered your password?{' '}
                  <Link
                    href="/login"
                    className="rounded-sm font-medium text-emerald-900 underline decoration-emerald-900/40 underline-offset-4 transition-colors duration-150 hover:text-emerald-800 hover:decoration-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                  >
                    Sign in
                  </Link>
                </p>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
