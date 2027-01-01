import { cache, Suspense } from 'react';
import Link from 'next/link';
import { LandingExperience } from '@/src/components/landing/LandingExperience';
import { BrandMark } from '@/src/components/ui/FinanceChrome';
import { createClient } from '@/src/lib/supabase/server';

const getIsSignedIn = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  return !error && typeof data?.claims?.sub === 'string';
});

function AuthCtaLinks({
  isSignedIn,
  variant,
}: {
  isSignedIn: boolean;
  variant: 'header' | 'hero' | 'footer';
}) {
  if (isSignedIn) {
    return (
      <div
        className={
          variant === 'header'
            ? 'flex flex-wrap items-center gap-2.5'
            : 'flex flex-wrap items-center justify-center gap-3'
        }
      >
        <Link
          href="/dashboard"
          className={
            variant === 'header'
              ? 'inline-flex items-center justify-center rounded-sm bg-emerald-900 px-3.5 py-1.5 text-sm font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none'
              : 'inline-flex items-center justify-center rounded-sm bg-emerald-900 px-5 py-2.5 text-sm font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none'
          }
        >
          Open Dashboard
        </Link>
      </div>
    );
  }

  if (variant === 'header') {
    return (
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <Link
          href="/login"
          className="inline-flex items-center justify-center rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none sm:px-3 sm:text-sm"
        >
          Sign in
        </Link>
        <Link
          href="/signup"
          className="inline-flex items-center justify-center rounded-sm bg-emerald-900 px-2.5 py-1.5 text-xs font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none sm:px-3.5 sm:text-sm"
        >
          <span className="sm:hidden">Create account</span>
          <span className="hidden sm:inline">Create free account</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <Link
        href="/signup"
        className="inline-flex items-center justify-center rounded-sm bg-emerald-900 px-5 py-2.5 text-sm font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none"
      >
        Create free account
      </Link>
      <Link
        href="/login"
        className="inline-flex items-center justify-center rounded-sm border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-900 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none"
      >
        Sign in
      </Link>
    </div>
  );
}

function AuthCtaFallback({
  variant,
}: {
  variant: 'header' | 'hero' | 'footer';
}) {
  return <AuthCtaLinks isSignedIn={false} variant={variant} />;
}

async function AuthCta({
  variant,
}: {
  variant: 'header' | 'hero' | 'footer';
}) {
  const isSignedIn = await getIsSignedIn();
  return <AuthCtaLinks isSignedIn={isSignedIn} variant={variant} />;
}

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#fafaf9] text-zinc-950">
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xs text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <BrandMark />
            <span>Kuenta</span>
          </Link>

          <nav aria-label="Account actions">
            <Suspense fallback={<AuthCtaFallback variant="header" />}>
              <AuthCta variant="header" />
            </Suspense>
          </nav>
        </div>
      </header>

      <LandingExperience
        heroCta={
          <Suspense fallback={<AuthCtaFallback variant="hero" />}>
            <AuthCta variant="hero" />
          </Suspense>
        }
        footerCta={
          <Suspense fallback={<AuthCtaFallback variant="footer" />}>
            <AuthCta variant="footer" />
          </Suspense>
        }
      />
    </div>
  );
}
