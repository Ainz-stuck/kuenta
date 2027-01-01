import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  CategoryManager,
  type CustomCategoryItem,
  type PresetCategoryItem,
} from '@/src/components/settings/CategoryManager';
import { PasswordSettingsForm } from '@/src/components/settings/PasswordSettingsForm';
import { ProfileSettingsForm } from '@/src/components/settings/ProfileSettingsForm';
import { QuickAddModal } from '@/src/components/transactions/QuickAddModal';
import { AppHeader } from '@/src/components/ui/FinanceChrome';
import { resolveSafeTimeZone } from '@/src/lib/dates';
import { resolveSafeCurrencyCode } from '@/src/lib/money';
import { createClient } from '@/src/lib/supabase/server';
import type {
  AccountBalanceRow,
  CategoryRow,
} from '@/src/types/database.types';

export const metadata: Metadata = {
  title: 'Settings — Kuenta',
  description:
    'Configure display currency, timezone, custom categories, and account password in Kuenta.',
};

function SettingsSkeleton(): React.JSX.Element {
  return (
    <div
      aria-busy="true"
      aria-label="Loading settings"
      className="min-h-screen bg-[#fafaf9] text-zinc-950"
    >
      <AppHeader
        activePage="settings"
        showSignOut={false}
        rightSlot={
          <div className="h-9 w-28 animate-pulse rounded-sm bg-emerald-900/20 motion-reduce:animate-none" />
        }
      />

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        <div className="space-y-2">
          <div className="h-7 w-32 animate-pulse rounded-xs bg-zinc-200 motion-reduce:animate-none" />
          <div className="h-4 w-72 animate-pulse rounded-xs bg-zinc-200/60 motion-reduce:animate-none" />
        </div>

        <div className="space-y-4 rounded-md border border-zinc-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="h-10 animate-pulse rounded-sm bg-zinc-100 motion-reduce:animate-none" />
            <div className="h-10 animate-pulse rounded-sm bg-zinc-100 motion-reduce:animate-none" />
          </div>
        </div>

        <div className="space-y-4 rounded-md border border-zinc-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
          <div className="h-5 w-40 animate-pulse rounded-xs bg-zinc-200 motion-reduce:animate-none" />
          <div className="h-16 animate-pulse rounded-sm bg-zinc-100 motion-reduce:animate-none" />
          <div className="h-16 animate-pulse rounded-sm bg-zinc-100 motion-reduce:animate-none" />
        </div>
      </main>
    </div>
  );
}

async function SettingsContent(): Promise<React.JSX.Element> {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  const userId =
    typeof claimsData?.claims?.sub === 'string' ? claimsData.claims.sub : null;

  if (claimsError || !userId) {
    redirect('/login?next=%2Fsettings');
  }

  const claimsEmail =
    typeof claimsData?.claims?.email === 'string'
      ? claimsData.claims.email
      : null;

  const [profileRes, walletsRes, categoriesRes, userRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('currency_code, timezone')
      .eq('id', userId)
      .maybeSingle(),
    supabase.rpc('get_account_balances'),
    supabase
      .from('categories')
      .select('id, user_id, name, type, color')
      .order('type', { ascending: true })
      .order('name', { ascending: true }),
    claimsEmail ? Promise.resolve(null) : supabase.auth.getUser(),
  ]);

  const userEmail = claimsEmail ?? userRes?.data.user?.email ?? null;

  const queryErrors: string[] = [];
  if (profileRes.error) {
    queryErrors.push(`Profile: ${profileRes.error.message}`);
  }
  if (walletsRes.error) {
    queryErrors.push(`Wallets: ${walletsRes.error.message}`);
  }
  if (categoriesRes.error) {
    queryErrors.push(`Categories: ${categoriesRes.error.message}`);
  }

  const currencyCode = resolveSafeCurrencyCode(profileRes.data?.currency_code);
  const timeZone = resolveSafeTimeZone(profileRes.data?.timezone);

  const activeWallets: Pick<
    AccountBalanceRow,
    'id' | 'name' | 'type' | 'balance_minor'
  >[] = (walletsRes.data ?? [])
    .filter((w) => !w.is_archived)
    .map(({ id, name, type, balance_minor }) => ({
      id,
      name,
      type,
      balance_minor,
    }));

  const allCategories = (categoriesRes.data ?? []) as Pick<
    CategoryRow,
    'id' | 'user_id' | 'name' | 'type' | 'color'
  >[];

  const customRaw = allCategories.filter((cat) => cat.user_id === userId);
  const presetCategories: PresetCategoryItem[] = allCategories
    .filter((cat) => cat.user_id === null)
    .map(({ id, name, type, color }) => ({ id, name, type, color }));

  // Compute exact transaction + budget usage counts per custom category in parallel
  const usageCounts =
    customRaw.length > 0
      ? await Promise.all(
          customRaw.map(async (cat) => {
            const [txCountRes, budgetCountRes] = await Promise.all([
              supabase
                .from('transactions')
                .select('id', { count: 'exact', head: true })
                .eq('user_id', userId)
                .eq('category_id', cat.id),
              supabase
                .from('budgets')
                .select('id', { count: 'exact', head: true })
                .eq('user_id', userId)
                .eq('category_id', cat.id),
            ]);

            return {
              id: cat.id,
              transactionCount: txCountRes.count ?? 0,
              budgetCount: budgetCountRes.count ?? 0,
            };
          })
        )
      : [];

  const usageById = new Map(usageCounts.map((item) => [item.id, item]));

  const customCategories: CustomCategoryItem[] = customRaw.map((cat) => {
    const counts = usageById.get(cat.id);
    return {
      id: cat.id,
      name: cat.name,
      type: cat.type,
      color: cat.color,
      transactionCount: counts?.transactionCount ?? 0,
      budgetCount: counts?.budgetCount ?? 0,
    };
  });

  const modalCategories: Pick<CategoryRow, 'id' | 'name' | 'type'>[] =
    allCategories.map(({ id, name, type }) => ({ id, name, type }));

  return (
    <div className="min-h-screen bg-[#fafaf9] text-zinc-950">
      <AppHeader
        activePage="settings"
        rightSlot={
          <QuickAddModal
            wallets={activeWallets}
            categories={modalCategories}
            currencyCode={currencyCode}
            timeZone={timeZone}
          />
        }
      />

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Settings
            </h1>
            <p className="mt-1 text-sm text-zinc-600">
              Manage display preferences, custom categories, and account security.
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs text-zinc-600">
            <span className="rounded-xs border border-zinc-200/90 bg-white px-2 py-1 shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
              {currencyCode}
            </span>
            <span className="rounded-xs border border-zinc-200/90 bg-white px-2 py-1 shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
              {timeZone}
            </span>
          </div>
        </div>

        {queryErrors.length > 0 ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div>
              <p className="font-medium">
                Some settings data could not be loaded.
              </p>
              <p className="mt-0.5 text-xs text-red-800">
                {queryErrors.join(' · ')}
              </p>
            </div>
            <Link
              href="/settings"
              className="shrink-0 rounded-sm border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 transition-colors duration-150 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              Retry
            </Link>
          </div>
        ) : null}

        {/* Band 1: Profile Preferences */}
        <section aria-labelledby="profile-preferences-heading" className="space-y-3">
          <div>
            <h2
              id="profile-preferences-heading"
              className="text-base font-semibold tracking-tight text-zinc-950"
            >
              Profile preferences
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600">
              Currency formatting and month boundary timezone used across your
              ledger.
            </p>
          </div>

          <ProfileSettingsForm
            key={`${currencyCode}-${timeZone}`}
            initialCurrencyCode={currencyCode}
            initialTimeZone={timeZone}
          />
        </section>

        {/* Band 2: Custom & Preset Categories */}
        <section aria-labelledby="categories-heading" className="space-y-3">
          <div>
            <h2
              id="categories-heading"
              className="text-base font-semibold tracking-tight text-zinc-950"
            >
              Categories
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600">
              Add custom expense or income categories, rename or recolor them,
              or remove ones you no longer need.
            </p>
          </div>

          {categoriesRes.error ? (
            <div
              role="alert"
              className="rounded-md border border-zinc-200/90 bg-white px-4 py-8 text-center shadow-[0_1px_2px_rgba(9,9,11,0.03)]"
            >
              <p className="text-sm font-medium text-zinc-950">
                Categories are temporarily unavailable
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-zinc-600">
                Your custom and preset categories could not be loaded right now.
                Reload to try again.
              </p>
              <div className="mt-4">
                <Link
                  href="/settings"
                  className="inline-flex h-9 items-center justify-center rounded-sm border border-zinc-300/90 bg-white px-3.5 text-sm font-medium text-zinc-900 transition-all duration-150 hover:border-zinc-400 hover:bg-zinc-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Retry
                </Link>
              </div>
            </div>
          ) : (
            <CategoryManager
              customCategories={customCategories}
              presetCategories={presetCategories}
            />
          )}
        </section>

        {/* Band 3: Account Security */}
        <section aria-labelledby="account-security-heading" className="space-y-3">
          <div>
            <h2
              id="account-security-heading"
              className="text-base font-semibold tracking-tight text-zinc-950"
            >
              Account security
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600">
              Update your Kuenta login password at any time.
            </p>
          </div>

          <PasswordSettingsForm email={userEmail} />
        </section>
      </main>
    </div>
  );
}

export default function SettingsPage(): React.JSX.Element {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}
