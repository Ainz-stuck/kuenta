'use client';

import React, { useId, useRef, useState, type FormEvent } from 'react';
import { useToast } from '@/src/components/ui/ToastProvider';
import { createClient } from '@/src/lib/supabase/client';

export interface PasswordSettingsFormProps {
  email: string | null;
}

function formatPasswordChangeError(message: string | undefined): string {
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
  if (normalized.includes('reauthentication') || normalized.includes('session')) {
    return 'Your session needs to be refreshed before changing your password. Sign out and sign back in, then try again.';
  }
  return 'Could not update your password. Check your connection and try again.';
}

export function PasswordSettingsForm({
  email,
}: PasswordSettingsFormProps): React.JSX.Element {
  const { toast } = useToast();
  const idPrefix = useId();
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const confirmInputRef = useRef<HTMLInputElement>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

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
        const message = formatPasswordChangeError(error.message);
        setFormError(message);
        toast({ message, tone: 'error' });
        return;
      }

      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      toast({ message: 'Password updated', tone: 'success' });
    } catch (err) {
      const message = formatPasswordChangeError(
        err instanceof Error ? err.message : undefined
      );
      setFormError(message);
      toast({ message, tone: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  }

  const passwordId = `${idPrefix}-new-password`;
  const confirmId = `${idPrefix}-confirm-password`;

  return (
    <div className="divide-y divide-zinc-200/80 rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
      <div className="flex flex-wrap items-baseline justify-between gap-2 bg-zinc-50/70 px-5 py-4 sm:px-6">
        <span className="text-xs font-medium text-zinc-600">Signed in as</span>
        <span className="font-mono text-sm font-medium text-zinc-950">
          {email ?? 'Authenticated user'}
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        aria-busy={isSubmitting}
        className="space-y-4 p-5 sm:p-6"
      >
        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-sm border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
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
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
            <span>{formError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor={passwordId}
              className="block text-xs font-medium text-zinc-700"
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
                aria-invalid={Boolean(passwordError)}
                className={`block h-10 w-full rounded-sm border bg-white pr-16 pl-3 text-base text-zinc-950 shadow-[0_1px_2px_rgba(9,9,11,0.02)] placeholder:text-zinc-500 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 disabled:text-zinc-600 sm:text-sm ${
                  passwordError
                    ? 'border-red-600'
                    : 'border-zinc-300/90 hover:border-zinc-400'
                }`}
              />
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-pressed={showPassword}
                aria-controls={passwordId}
                className="absolute inset-y-1 right-1 inline-flex items-center justify-center rounded-sm px-2 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {passwordError ? (
              <p role="alert" className="text-xs font-medium text-red-700">
                {passwordError}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={confirmId}
              className="block text-xs font-medium text-zinc-700"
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
              aria-invalid={Boolean(confirmError)}
              className={`block h-10 w-full rounded-sm border bg-white px-3 text-base text-zinc-950 shadow-[0_1px_2px_rgba(9,9,11,0.02)] placeholder:text-zinc-500 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 disabled:text-zinc-600 sm:text-sm ${
                confirmError
                  ? 'border-red-600'
                  : 'border-zinc-300/90 hover:border-zinc-400'
              }`}
            />
            {confirmError ? (
              <p role="alert" className="text-xs font-medium text-red-700">
                {confirmError}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-zinc-200/80 pt-4">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex h-9 items-center justify-center rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-emerald-900/60 disabled:active:scale-100"
          >
            {isSubmitting ? 'Updating password…' : 'Update password'}
          </button>
        </div>
      </form>
    </div>
  );
}
