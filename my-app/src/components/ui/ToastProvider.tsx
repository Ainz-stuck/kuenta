'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatMonthDisplay } from '@/src/lib/dates';

export interface ToastOptions {
  message: string;
  tone?: 'success' | 'error';
}

interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

interface ToastContextValue {
  toast: (opts: ToastOptions) => void;
}

const DEFAULT_TOAST_CONTEXT: ToastContextValue = {
  toast: () => {},
};

const ToastContext = createContext<ToastContextValue>(DEFAULT_TOAST_CONTEXT);

const AUTO_DISMISS_MS = 4000;
const MAX_VISIBLE_TOASTS = 4;

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

export function ToastProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({ message, tone = 'success' }: ToastOptions) => {
      const trimmed = message.trim();
      if (!trimmed) {
        return;
      }

      const id = nextIdRef.current++;
      setToasts((prev) => {
        const next = [...prev, { id, message: trimmed, tone }];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
          for (const old of evicted) {
            const oldTimer = timersRef.current.get(old.id);
            if (oldTimer !== undefined) {
              clearTimeout(oldTimer);
              timersRef.current.delete(old.id);
            }
          }
          return next.slice(-MAX_VISIBLE_TOASTS);
        }
        return next;
      });

      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, AUTO_DISMISS_MS);
      timersRef.current.set(id, timer);
    },
    []
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const contextValue = useMemo<ToastContextValue>(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}

      <div
        aria-live="polite"
        aria-relevant="additions text"
        className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2 sm:right-6 sm:bottom-6 sm:left-auto sm:translate-x-0"
      >
        {toasts.map((item) => {
          const isError = item.tone === 'error';
          return (
            <div
              key={item.id}
              role="status"
              className={`kuenta-toast-enter pointer-events-auto flex items-start gap-2.5 rounded-sm border border-zinc-200/90 bg-white py-2.5 pr-2.5 pl-3 text-sm text-zinc-950 shadow-lg ring-1 ring-zinc-950/5 transition-opacity duration-150 motion-reduce:transition-none ${
                isError
                  ? 'border-l-2 border-l-red-700'
                  : 'border-l-2 border-l-emerald-800'
              }`}
            >
              {isError ? (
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
              ) : (
                <svg
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800"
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
              )}

              <p className="min-w-0 flex-1 break-words leading-5 text-zinc-950">
                {item.message}
              </p>

              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-zinc-500 transition-all duration-150 hover:bg-zinc-100 hover:text-zinc-950 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none"
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export interface MonthStepperProps {
  basePath: string;
  selectedMonth: string;
  prevMonth: string;
  nextMonth: string;
}

const MONTH_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Feb' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Apr' },
  { value: '05', label: 'May' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Aug' },
  { value: '09', label: 'Sep' },
  { value: '10', label: 'Oct' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dec' },
];

function parseMonthParts(monthKey: string): { year: string; month: string } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey);
  if (!match) {
    return { year: '2026', month: '01' };
  }
  return { year: match[1], month: match[2] };
}

export function MonthStepperClient({
  basePath,
  selectedMonth,
  prevMonth,
  nextMonth,
}: MonthStepperProps): React.JSX.Element {
  const router = useRouter();
  const idPrefix = useId();
  const initialParts = parseMonthParts(selectedMonth);

  const [yearPart, setYearPart] = useState(initialParts.year);
  const [monthPart, setMonthPart] = useState(initialParts.month);

  const yearOptions = useMemo(() => {
    const selectedYearNum = Number.parseInt(initialParts.year, 10) || 2026;
    const minYear = Math.min(2020, selectedYearNum - 2);
    const maxYear = Math.max(2030, selectedYearNum + 4);
    const years: string[] = [];
    for (let y = minYear; y <= maxYear; y += 1) {
      years.push(String(y));
    }
    return years;
  }, [initialParts.year]);

  const combinedMonth = `${yearPart}-${monthPart}`;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(`${basePath}?month=${encodeURIComponent(combinedMonth)}`);
  }

  const monthSelectId = `${idPrefix}-month`;
  const yearSelectId = `${idPrefix}-year`;

  return (
    <div className="flex max-w-full min-w-0 items-center rounded-sm border border-zinc-300/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
      <Link
        href={`${basePath}?month=${encodeURIComponent(prevMonth)}`}
        aria-label={`Previous month (${formatMonthDisplay(prevMonth, 'long')})`}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-l-sm border-r border-zinc-200 text-zinc-600 transition-all duration-150 hover:bg-zinc-50 hover:text-zinc-950 active:scale-95 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
      >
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
          <path d="m15 18-6-6 6-6" />
        </svg>
      </Link>

      <form
        method="GET"
        action={basePath}
        onSubmit={handleSubmit}
        className="flex min-w-0 items-center"
      >
        <input type="hidden" name="month" value={combinedMonth} />

        <label htmlFor={monthSelectId} className="sr-only">
          Select month
        </label>
        <select
          id={monthSelectId}
          value={monthPart}
          onChange={(event) => setMonthPart(event.target.value)}
          className="h-9 bg-transparent px-2 text-base font-medium text-zinc-900 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 sm:text-sm"
        >
          {MONTH_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <label htmlFor={yearSelectId} className="sr-only">
          Select year
        </label>
        <select
          id={yearSelectId}
          value={yearPart}
          onChange={(event) => setYearPart(event.target.value)}
          className="h-9 border-l border-zinc-200 bg-transparent px-2 font-mono text-base font-medium tabular-nums text-zinc-900 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 sm:text-sm"
        >
          {yearOptions.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>

        <button
          type="submit"
          className="h-9 shrink-0 border-l border-zinc-200 px-3 text-sm font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-50 hover:text-zinc-950 active:scale-[0.98] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
        >
          Go
        </button>
      </form>

      <Link
        href={`${basePath}?month=${encodeURIComponent(nextMonth)}`}
        aria-label={`Next month (${formatMonthDisplay(nextMonth, 'long')})`}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-r-sm border-l border-zinc-200 text-zinc-600 transition-all duration-150 hover:bg-zinc-50 hover:text-zinc-950 active:scale-95 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
      >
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
          <path d="m9 18 6-6-6-6" />
        </svg>
      </Link>
    </div>
  );
}
