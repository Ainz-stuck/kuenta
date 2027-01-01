'use client';

import React, { useId, useMemo, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { updateProfile } from '@/src/actions/profile';
import { useToast } from '@/src/components/ui/ToastProvider';
import { COMMON_TIMEZONES } from '@/src/lib/dates';
import {
  SUPPORTED_CURRENCIES,
  type SupportedCurrencyCode,
} from '@/src/lib/money';

export interface ProfileSettingsFormProps {
  initialCurrencyCode: SupportedCurrencyCode;
  initialTimeZone: string;
}

export function ProfileSettingsForm({
  initialCurrencyCode,
  initialTimeZone,
}: ProfileSettingsFormProps): React.JSX.Element {
  const router = useRouter();
  const { toast } = useToast();
  const idPrefix = useId();

  const [currencyCode, setCurrencyCode] =
    useState<SupportedCurrencyCode>(initialCurrencyCode);
  const [timeZone, setTimeZone] = useState<string>(initialTimeZone);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [isPending, startTransition] = useTransition();

  const timezoneOptions = useMemo(() => {
    const options = [...COMMON_TIMEZONES];
    if (initialTimeZone && !options.includes(initialTimeZone)) {
      options.unshift(initialTimeZone);
    }
    return options;
  }, [initialTimeZone]);

  const hasChanges =
    currencyCode !== initialCurrencyCode || timeZone !== initialTimeZone;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || !hasChanges) {
      return;
    }

    setFormError(null);
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await updateProfile({
          currency_code: currencyCode,
          timezone: timeZone,
        });

        if (!result.success) {
          setFormError(result.error);
          if (result.fieldErrors) {
            setFieldErrors(result.fieldErrors);
          }
          toast({ message: result.error, tone: 'error' });
          return;
        }

        toast({ message: 'Profile preferences updated', tone: 'success' });
        router.refresh();
      } catch {
        const message =
          'Could not save preferences. Check your connection and try again.';
        setFormError(message);
        toast({ message, tone: 'error' });
      }
    });
  }

  const currencyId = `${idPrefix}-currency`;
  const timezoneId = `${idPrefix}-timezone`;
  const currencyError = fieldErrors.currency_code?.[0];
  const timezoneError = fieldErrors.timezone?.[0];

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={isPending}
      className="space-y-5 rounded-md border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:p-6"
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

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor={currencyId}
            className="block text-xs font-medium text-zinc-700"
          >
            Display currency
          </label>
          <select
            id={currencyId}
            name="currency_code"
            disabled={isPending}
            value={currencyCode}
            onChange={(event) => {
              setCurrencyCode(event.target.value as SupportedCurrencyCode);
              setFormError(null);
              setFieldErrors((prev) => {
                if (!('currency_code' in prev)) return prev;
                const next = { ...prev };
                delete next.currency_code;
                return next;
              });
            }}
            aria-invalid={Boolean(currencyError)}
            aria-describedby={
              currencyError ? `${currencyId}-error` : `${currencyId}-note`
            }
            className={`block h-10 w-full rounded-sm border bg-white px-3 text-base text-zinc-950 shadow-[0_1px_2px_rgba(9,9,11,0.02)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 disabled:text-zinc-600 sm:text-sm ${
              currencyError
                ? 'border-red-600'
                : 'border-zinc-300/90 hover:border-zinc-400'
            }`}
          >
            {SUPPORTED_CURRENCIES.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.label}
              </option>
            ))}
          </select>
          {currencyError ? (
            <p
              id={`${currencyId}-error`}
              role="alert"
              className="text-xs font-medium text-red-700"
            >
              {currencyError}
            </p>
          ) : (
            <p id={`${currencyId}-note`} className="text-xs leading-5 text-zinc-600">
              Changing display currency reformats symbols across Kuenta without
              applying foreign exchange conversion to existing amounts.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={timezoneId}
            className="block text-xs font-medium text-zinc-700"
          >
            IANA timezone
          </label>
          <select
            id={timezoneId}
            name="timezone"
            disabled={isPending}
            value={timeZone}
            onChange={(event) => {
              setTimeZone(event.target.value);
              setFormError(null);
              setFieldErrors((prev) => {
                if (!('timezone' in prev)) return prev;
                const next = { ...prev };
                delete next.timezone;
                return next;
              });
            }}
            aria-invalid={Boolean(timezoneError)}
            aria-describedby={
              timezoneError ? `${timezoneId}-error` : `${timezoneId}-note`
            }
            className={`block h-10 w-full rounded-sm border bg-white px-3 font-mono text-base text-zinc-950 shadow-[0_1px_2px_rgba(9,9,11,0.02)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 disabled:text-zinc-600 sm:text-sm ${
              timezoneError
                ? 'border-red-600'
                : 'border-zinc-300/90 hover:border-zinc-400'
            }`}
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
          {timezoneError ? (
            <p
              id={`${timezoneId}-error`}
              role="alert"
              className="text-xs font-medium text-red-700"
            >
              {timezoneError}
            </p>
          ) : (
            <p id={`${timezoneId}-note`} className="text-xs leading-5 text-zinc-600">
              Controls monthly budget cutoffs, ledger timestamps, and Quick add
              date defaults.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-zinc-200/80 pt-4">
        {hasChanges ? (
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              setCurrencyCode(initialCurrencyCode);
              setTimeZone(initialTimeZone);
              setFormError(null);
              setFieldErrors({});
            }}
            className="inline-flex h-9 items-center justify-center rounded-sm border border-zinc-300/90 bg-white px-3.5 text-sm font-medium text-zinc-800 transition-all duration-150 hover:border-zinc-400 hover:bg-zinc-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            Reset
          </button>
        ) : null}

        <button
          type="submit"
          disabled={isPending || !hasChanges}
          className="inline-flex h-9 items-center justify-center rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-emerald-900/50 disabled:active:scale-100"
        >
          {isPending ? 'Saving…' : 'Save preferences'}
        </button>
      </div>
    </form>
  );
}
