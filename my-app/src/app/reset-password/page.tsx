'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BrandMark } from '@/src/components/ui/FinanceChrome';
import { useToast } from '@/src/components/ui/ToastProvider';
import { createClient } from '@/src/lib/supabase/client';

function formatPasswordUpdateError(message: string | undefined): string {
  const normalized = (message ?? '').toLowerCase();
  if (
    normalized.includes('same password') ||
    normalized.includes('different from the old password')
  ) {
    return 'Choose a new password that is different from your current password.';
  }
  if (normalized.includes('at least') || normalized.includes('weak password')) {
    return 'Password must be at least 8 characters.';
  }
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many attempts right now. Wait a moment and try again.';
  }
  if (normalized.includes('session') || normalized.includes('expired')) {
    return 'Your recovery session has expired. Request a new password reset link.';
  }
  return 'Could not update your password. Check your connection and try again.';
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();

  const passwordId = useId();
  const passwordErrorId = useId();
  const confirmId = useId();
  const confirmErrorId = useId();

  const passwordInputRef = useRef<HTMLInputElement>(null);
  const confirmInputRef = useRef<HTMLInputElement>(null);

  const [sessionState, setSessionState] = useState<'checking' | 'ready' | 'missing'>('checking');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    try {
      const supabase = createClient();

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === 'PASSWORD_RECOVERY' || session) {
          setSessionState('ready');
        }
      });
      unsubscribe = () => subscription.unsubscribe();

      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (!active) return;
          setSessionState(data.session ? 'ready' : 'missing');
        })
        .catch(() => {
          if (!active) return;
          setSessionState('missing');
        });
    } catch {
      queueMicrotask(() => {
        if (active) {
          setSessionState('missing');
        }
      });
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    let nextPasswordError: string | null = null;
    let nextConfirmError: string | null = null;

    if (!password) {
      nextPasswordError = 'Enter a new password.';
    } else if (password.length < 8) {
      nextPasswordError = 'Password must be at least 8 characters.';
    }

    if (!confirmPassword) {
      nextConfirmError = 'Confirm your new password.';
    } else if (password !== confirmPassword) {
      nextConfirmError = 'Passwords do not match.';
    }

    if (nextPasswordError || nextConfirmError) {
      setPasswordError(nextPasswordError);
      setConfirmError(nextConfirmError);
      setFormError(null);
      if (nextPasswordError) {
        passwordInputRef.current?.focus();
      } else {
        confirmInputRef.current?.focus();
      }
      return;
    }

    setPasswordError(null);
    setConfirmError(null);
    setFormError(null);
    setIsSubmitting(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        setIsSubmitting(false);
        setFormError(formatPasswordUpdateError(error.message));
        return;
      }

      toast({ message: 'Password updated', tone: 'success' });
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : undefined;
      setIsSubmitting(false);
      setFormError(formatPasswordUpdateError(message));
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
              Choose a new password
            </h1>
            <p className="text-sm leading-6 text-zinc-600">
              Set a new password with at least 8 characters for your Kuenta
              account.
            </p>
          </div>

          {sessionState === 'checking' ? (
            <div
              aria-busy="true"
              className="space-y-4 border-t border-zinc-200 pt-6"
            >
              <div className="h-11 w-full animate-pulse rounded-sm bg-zinc-100 motion-reduce:animate-none" />
              <div className="h-11 w-full animate-pulse rounded-sm bg-zinc-100 motion-reduce:animate-none" />
              <div className="h-11 w-full animate-pulse rounded-sm bg-zinc-200 motion-reduce:animate-none" />
            </div>
          ) : sessionState === 'missing' ? (
            <div className="space-y-5 border-t border-zinc-200 pt-6">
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
                <span>
                  Your password reset link is invalid or has expired. Request a
                  new reset email to continue.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/forgot-password"
                  className="inline-flex h-11 items-center justify-center rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Request new link
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center justify-center rounded-sm border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-950 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Back to sign in
                </Link>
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
                  htmlFor={passwordId}
                  className="block text-sm font-medium text-zinc-950"
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    ref={passwordInputRef}
                    id={passwordId}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    disabled={isSubmitting}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (passwordError) setPasswordError(null);
                      if (formError) setFormError(null);
                    }}
                    placeholder="Minimum 8 characters"
                    aria-invalid={passwordError ? true : undefined}
                    aria-describedby={passwordError ? passwordErrorId : undefined}
                    className={`block h-11 w-full rounded-sm border bg-white pr-20 pl-3 text-base text-zinc-950 placeholder:text-zinc-500 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:text-zinc-600 sm:text-sm ${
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
                    className="absolute inset-y-1 right-1 inline-flex min-w-14 items-center justify-center rounded-sm px-2.5 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
                  >
                    {showPassword ? 'Hide' : 'Show'}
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
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={confirmId}
                  className="block text-sm font-medium text-zinc-950"
                >
                  Confirm new password
                </label>
                <input
                  ref={confirmInputRef}
                  id={confirmId}
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  disabled={isSubmitting}
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (confirmError) setConfirmError(null);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Re-enter your new password"
                  aria-invalid={confirmError ? true : undefined}
                  aria-describedby={confirmError ? confirmErrorId : undefined}
                  className={`block h-11 w-full rounded-sm border bg-white px-3 text-base text-zinc-950 placeholder:text-zinc-500 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:text-zinc-600 sm:text-sm ${
                    confirmError
                      ? 'border-red-600 hover:border-red-700'
                      : 'border-zinc-300 hover:border-zinc-400'
                  }`}
                />
                {confirmError ? (
                  <p
                    id={confirmErrorId}
                    role="alert"
                    className="text-xs font-medium leading-5 text-red-700"
                  >
                    {confirmError}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex h-11 w-full items-center justify-center rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-emerald-900/70"
              >
                {isSubmitting ? 'Updating password…' : 'Update password'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
