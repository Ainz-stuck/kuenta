import { cache, Suspense } from 'react';
import Link from 'next/link';
import {
  LandingWorkbench,
  TransferWalkthrough,
  WorkflowAccordion,
} from '@/src/components/landing/LandingExperience';
import {
  BrandMark,
  WALLET_TYPE_LABELS,
  WalletTypeIcon,
} from '@/src/components/ui/FinanceChrome';
import { createClient } from '@/src/lib/supabase/server';
import type { AccountType } from '@/src/types/database.types';

const BTN_BASE =
  'inline-flex items-center justify-center rounded-sm font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none';
const BTN_PRIMARY = `${BTN_BASE} bg-emerald-900 text-white hover:bg-emerald-800`;
const BTN_SECONDARY = `${BTN_BASE} border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100`;
const BENTO_CARD =
  'flex flex-col justify-between rounded-md border border-zinc-200/90 bg-[#fafaf9]/75 p-6 transition-[border-color,background-color,box-shadow] duration-200 ease-out hover:border-zinc-300 hover:bg-white hover:shadow-[0_10px_28px_rgba(9,9,11,0.06)] sm:p-7 motion-reduce:transition-none';

const WALLET_TYPE_MATRIX: ReadonlyArray<{
  type: AccountType;
  rule: string;
  polarityLabel: string;
  allowsNegative?: boolean;
}> = [
  { type: 'cash', rule: 'Opening balance in PHP · auto-provisioned on signup', polarityLabel: 'Positive' },
  { type: 'bank', rule: 'Savings or payroll · paired atomic transfer legs', polarityLabel: 'Positive' },
  { type: 'e_wallet', rule: 'GCash & Maya · cash-ins excluded from budgets', polarityLabel: 'Positive' },
  { type: 'credit_card', rule: 'Tracks unpaid balance deducted from net worth', polarityLabel: 'Allows negative', allowsNegative: true },
];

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
  const isHeader = variant === 'header';
  if (isSignedIn) {
    return (
      <div className={`flex flex-wrap items-center ${isHeader ? 'gap-2.5' : 'justify-center gap-3'}`}>
        <Link href="/dashboard" className={`${BTN_PRIMARY} text-sm ${isHeader ? 'px-3.5 py-1.5' : 'px-5 py-2.5'}`}>
          Open Dashboard
        </Link>
      </div>
    );
  }

  if (isHeader) {
    return (
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <Link href="/login" className={`${BTN_SECONDARY} px-2.5 py-1.5 text-xs sm:px-3 sm:text-sm`}>
          Sign in
        </Link>
        <Link href="/signup" className={`${BTN_PRIMARY} px-2.5 py-1.5 text-xs sm:px-3.5 sm:text-sm`}>
          <span className="sm:hidden">Create account</span>
          <span className="hidden sm:inline">Create free account</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <Link href="/signup" className={`${BTN_PRIMARY} px-5 py-2.5 text-sm`}>
        Create free account
      </Link>
      <Link href="/login" className={`${BTN_SECONDARY} px-5 py-2.5 text-sm`}>
        Sign in
      </Link>
    </div>
  );
}

async function AuthCta({ variant }: { variant: 'header' | 'hero' | 'footer' }) {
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
            <Suspense fallback={<AuthCtaLinks isSignedIn={false} variant="header" />}>
              <AuthCta variant="header" />
            </Suspense>
          </nav>
        </div>
      </header>

      <main className="w-full max-w-full flex-1 overflow-x-clip bg-[#fafaf9] text-zinc-950">
        {/* Chapter 1: Attention — Wide Cinematic-Center Hero + Live Interactive PHP Workbench */}
        <section
          aria-labelledby="hero-heading"
          className="bg-[radial-gradient(ellipse_75%_40%_at_50%_-12%,rgba(6,78,59,0.06),transparent)] px-4 pt-14 pb-20 sm:px-6 sm:pt-20 sm:pb-24 lg:pt-24 lg:pb-28"
        >
          <div className="mx-auto max-w-5xl text-center">
            <h1
              id="hero-heading"
              className="mx-auto max-w-5xl text-balance text-[clamp(2.5rem,5vw,4.5rem)] font-semibold leading-[1.06] tracking-[-0.035em] text-zinc-950"
            >
              Know where every peso stands
              <br className="hidden sm:inline" /> before you spend.
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-zinc-600 sm:text-lg sm:leading-8">
              Bring cash on hand, local bank accounts, GCash, Maya, and credit cards into one centavo-exact ledger — with monthly category guardrails that never double-count transfers.
            </p>

            <div className="mt-8 flex justify-center">
              <Suspense fallback={<AuthCtaLinks isSignedIn={false} variant="hero" />}>
                <AuthCta variant="hero" />
              </Suspense>
            </div>
          </div>

          <LandingWorkbench />
        </section>

        {/* Chapter 2: Interest — Gapless 4-Cell grid-flow-dense Bento */}
        <section
          aria-labelledby="bento-statement-heading"
          className="border-t border-zinc-200/80 bg-white px-4 py-24 sm:px-6 lg:py-32"
        >
          <div className="mx-auto max-w-6xl">
            <h2
              id="bento-statement-heading"
              className="max-w-5xl text-balance text-2xl font-semibold leading-[1.2] tracking-[-0.025em] text-zinc-950 sm:text-3xl lg:text-4xl"
            >
              Integer centavos, Manila months, and isolated rows — so every peso reconciles.
            </h2>

            <div className="mt-12 grid grid-cols-1 grid-flow-dense gap-4 md:grid-cols-12 lg:mt-16">
              {/* Cell 1 (7/12): Centavo-Exact Integer Math */}
              <article className={`${BENTO_CARD} md:col-span-7`}>
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-950">Centavo-exact integer math</h3>
                    <span className="text-xs font-medium text-zinc-600">64-bit integers</span>
                  </div>
                  <p className="mt-2.5 max-w-[54ch] text-sm leading-6 text-zinc-600">
                    Every transaction, opening balance, and budget limit is stored as signed integer centavos in PostgreSQL and formatted with exact BigInt division so peso totals never drift from floating-point rounding.
                  </p>
                </div>

                <div className="mt-6 rounded-sm border border-zinc-200 bg-white p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-center">
                    <div className="rounded-xs border border-zinc-200/80 bg-[#fafaf9] px-3 py-2.5">
                      <div className="text-[11px] font-medium text-zinc-600">Stored integer</div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-950">15050</div>
                    </div>
                    <div className="flex items-center justify-center text-xs text-zinc-600">
                      <span className="rounded-xs border border-emerald-200 bg-emerald-50 px-2 py-1 font-mono text-emerald-900">minor / 100</span>
                    </div>
                    <div className="rounded-xs border border-emerald-900/15 bg-emerald-50/50 px-3 py-2.5 text-left sm:text-right">
                      <div className="text-[11px] font-medium text-emerald-900">Displayed peso</div>
                      <div className="mt-1 text-base font-semibold tabular-nums text-zinc-950">₱150.50</div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 pt-3 text-xs">
                    <span className="font-mono text-[11px] text-zinc-600">485050 + 6420000 + 1245075 - 832025 = 7318100</span>
                    <span className="font-semibold tabular-nums text-emerald-900">₱73,181.00 · 0.00 drift</span>
                  </div>
                </div>
              </article>

              {/* Cell 2 (5/12): Local Month Boundaries */}
              <article className={`${BENTO_CARD} md:col-span-5`}>
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-950">Local month boundaries</h3>
                    <span className="text-xs font-medium text-zinc-600">Asia/Manila</span>
                  </div>
                  <p className="mt-2.5 text-sm leading-6 text-zinc-600">
                    A late-night purchase on March 31 stays inside your March budget instead of shifting early into April on a UTC server clock.
                  </p>
                </div>

                <div className="mt-6 rounded-sm border border-zinc-200 bg-white p-4">
                  <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600">
                    <span>March budget</span>
                    <span>April budget</span>
                  </div>
                  <div className="relative mt-2.5 grid grid-cols-1 overflow-hidden rounded-xs border border-zinc-200 text-xs sm:grid-cols-2">
                    <div className="bg-emerald-50/70 px-3 py-2.5">
                      <div className="text-xs font-semibold tabular-nums text-emerald-950">Mar 31 · 23:59</div>
                      <div className="mt-0.5 text-[11px] text-emerald-900">Stays in March</div>
                    </div>
                    <div className="border-t-2 border-t-zinc-900 bg-zinc-50 px-3 py-2.5 sm:border-t-0 sm:border-l-2 sm:border-l-zinc-900">
                      <div className="text-xs font-semibold tabular-nums text-zinc-900">Apr 01 · 00:00</div>
                      <div className="mt-0.5 text-[11px] text-zinc-600">Opens April</div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-xs tabular-nums text-zinc-600">Manila time (UTC+08:00) · never rolls 8 hours early</p>
                </div>
              </article>

              {/* Cell 3 (5/12): RLS Isolation & Safe CSV */}
              <article className={`${BENTO_CARD} md:col-span-5`}>
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-950">RLS isolation &amp; safe CSV</h3>
                    <span className="text-xs font-medium text-zinc-600">Per-user policies</span>
                  </div>
                  <p className="mt-2.5 text-sm leading-6 text-zinc-600">
                    PostgreSQL Row-Level Security scopes every wallet, ledger entry, category, and budget to your user ID. CSV exports neutralize spreadsheet formula prefixes.
                  </p>
                </div>

                <div className="mt-6 space-y-2.5 rounded-sm border border-zinc-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 pb-2.5">
                    <span className="text-xs font-medium text-zinc-900">Row policy</span>
                    <code className="font-mono text-[11px] text-emerald-900">auth.uid() = user_id</code>
                  </div>
                  <div className="overflow-x-auto font-mono text-[11px] leading-5 text-zinc-600">
                    <div className="text-zinc-900">Date,Wallet,Counterpart Wallet,Amount</div>
                    <div>2026-04-14,BPI Savings,GCash,-5000.00</div>
                    <div className="text-emerald-900">&quot;&apos;=SUM(A1)&quot; neutralized on export</div>
                  </div>
                </div>
              </article>

              {/* Cell 4 (7/12): Unified 4-Wallet Account Matrix */}
              <article className={`${BENTO_CARD} md:col-span-7`}>
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-950">Unified 4-wallet view</h3>
                    <span className="text-xs font-medium text-zinc-600">Four account types</span>
                  </div>
                  <p className="mt-2.5 max-w-[54ch] text-sm leading-6 text-zinc-600">
                    Each Philippine wallet type carries its own balance rules — from positive liquid accounts to negative credit card liabilities — with custom opening balances and non-destructive archiving.
                  </p>
                </div>

                <div className="mt-6 overflow-hidden rounded-sm border border-zinc-200 bg-white">
                  <ul className="divide-y divide-zinc-200">
                    {WALLET_TYPE_MATRIX.map((row) => (
                      <li key={row.type} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-zinc-200/80 bg-zinc-50">
                            <WalletTypeIcon type={row.type} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-zinc-950">{WALLET_TYPE_LABELS[row.type]}</div>
                            <div className="text-xs text-zinc-600">{row.rule}</div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-xs border px-1.5 py-0.5 text-[11px] font-medium ${
                            row.allowsNegative
                              ? 'border-red-200 bg-red-50 text-red-900'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          }`}
                        >
                          {row.polarityLabel}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="border-t border-zinc-200 bg-zinc-50/80 px-3.5 py-2 text-[11px] text-zinc-600">
                    Every wallet supports custom opening balances, soft-archive, and one-click restore without losing ledger history.
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Chapter 3: Desire — Deep-Jade #042f2e Sticky Split Transfer Walkthrough */}
        <TransferWalkthrough />

        {/* Chapter 4: Horizontal Workflow Accordion */}
        <WorkflowAccordion />

        {/* Chapter 5: Action — Bold Final CTA Band */}
        <section
          aria-labelledby="final-cta-heading"
          className="border-t border-zinc-200/80 bg-white px-4 py-20 sm:px-6 lg:py-28"
        >
          <div className="mx-auto max-w-3xl text-center">
            <h2
              id="final-cta-heading"
              className="text-balance text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-zinc-950 sm:text-4xl"
            >
              Start your centavo-exact Kuenta ledger.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-zinc-600">
              Sign up with an auto-provisioned Cash wallet in PHP, then add your Philippine banks, e-wallets, credit cards, and monthly category limits.
            </p>
            <div className="mt-8 flex justify-center">
              <Suspense fallback={<AuthCtaLinks isSignedIn={false} variant="footer" />}>
                <AuthCta variant="footer" />
              </Suspense>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 bg-[#fafaf9]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-8 text-center text-xs text-zinc-600 sm:flex-row sm:px-6 sm:text-left">
          <span className="inline-flex items-center gap-2 font-semibold text-zinc-950">
            <BrandMark />
            <span>Kuenta</span>
          </span>
          <span>Kuenta · Personal expense tracking &amp; budgeting · PHP (₱) · Asia/Manila</span>
        </div>
      </footer>
    </div>
  );
}
