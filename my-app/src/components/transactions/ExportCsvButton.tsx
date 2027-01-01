'use client';

import React, { useState } from 'react';
import { useToast } from '@/src/components/ui/ToastProvider';

export interface ExportCsvButtonProps {
  exportHref: string;
  label: string;
  disabled?: boolean;
}

function parseFilenameFromDisposition(headerValue: string | null): string {
  if (!headerValue) {
    return 'kuenta-transactions.csv';
  }

  const utf8Match = /filename\*\s*=\s*UTF-8''([^;\r\n]+)/i.exec(headerValue);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim());
      if (decoded) {
        return decoded;
      }
    } catch {
      // Fall through to standard filename parsing
    }
  }

  const quotedMatch = /filename\s*=\s*"([^"]+)"/i.exec(headerValue);
  if (quotedMatch?.[1]?.trim()) {
    return quotedMatch[1].trim();
  }

  const bareMatch = /filename\s*=\s*([^;\r\n]+)/i.exec(headerValue);
  if (bareMatch?.[1]?.trim()) {
    return bareMatch[1].trim();
  }

  return 'kuenta-transactions.csv';
}

export function ExportCsvButton({
  exportHref,
  label,
  disabled = false,
}: ExportCsvButtonProps): React.JSX.Element {
  const { toast } = useToast();
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleExport() {
    if (disabled || isExporting) {
      return;
    }

    setIsExporting(true);
    setErrorMessage(null);

    try {
      const response = await fetch(exportHref, {
        credentials: 'same-origin',
      });

      if (!response.ok) {
        let message = `Could not export CSV (HTTP ${response.status}).`;
        try {
          const payload = (await response.json()) as { error?: unknown };
          if (typeof payload?.error === 'string' && payload.error.trim()) {
            message = payload.error.trim();
          }
        } catch {
          // Response body was not JSON; use fallback message
        }
        setErrorMessage(message);
        toast({ message, tone: 'error' });
        return;
      }

      const blob = await response.blob();
      const filename = parseFilenameFromDisposition(
        response.headers.get('content-disposition')
      );

      const objectUrl = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = filename;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }

      toast({ message: 'CSV exported', tone: 'success' });
    } catch {
      const message =
        'Could not export CSV. Check your connection and try again.';
      setErrorMessage(message);
      toast({ message, tone: 'error' });
    } finally {
      setIsExporting(false);
    }
  }

  const isDisabled = disabled || isExporting;

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button
        type="button"
        disabled={isDisabled}
        onClick={handleExport}
        className={
          disabled
            ? 'inline-flex shrink-0 cursor-not-allowed items-center gap-2 whitespace-nowrap rounded-sm border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-medium text-zinc-400'
            : 'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-sm border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-900 tabular-nums shadow-[0_1px_2px_rgba(9,9,11,0.03)] transition-all duration-150 hover:border-zinc-400/80 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'
        }
      >
        <svg
          className={`h-4 w-4 shrink-0 ${disabled ? 'text-zinc-400' : 'text-zinc-600'}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M4 19h16" />
        </svg>
        <span>{isExporting ? 'Exporting...' : label}</span>
      </button>

      {errorMessage ? (
        <div
          role="alert"
          className="flex max-w-sm items-start gap-2 rounded-sm border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-900"
        >
          <span className="break-words">{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="shrink-0 rounded-xs font-medium text-red-800 underline underline-offset-2 hover:text-red-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
