# Expense Tracking & Budgeting App — System Architecture & Implementation Blueprint (Supabase Edition)

## 1. Executive Summary & Scope

This document defines the technical architecture, PostgreSQL schema, Row-Level Security (RLS) model, RPC functions, and phased implementation plan for a full-stack **Expense Tracking and Budgeting Application** powered by **Next.js** and **Supabase**.

### Core Objectives

* **Financial Accuracy:** Eliminate floating-point rounding bugs by storing all monetary values as integer minor units (`BIGINT`, e.g., centavos/cents).
* **Database-Enforced Isolation:** Use PostgreSQL Row-Level Security (RLS) so the database itself guarantees users can only read, mutate, or aggregate their own financial records.
* **Atomic Ledger Integrity:** Execute multi-step financial operations (such as wallet-to-wallet transfers) inside PostgreSQL RPC transactions.
* **Scalable MVP:** Deliver a fast, responsive personal finance tracker with multi-wallet support, transaction logging, monthly category budgets, threshold alerts, analytics charts, and CSV export, with a clear path to v2 features.

### Working Assumptions

* **Runtime:** Node.js (v22+ LTS) with TypeScript end-to-end.
* **Target Currency Support:** Configurable per user in `/settings` via `profiles.currency_code` (10 curated 2-decimal ISO-4217 currencies, defaulting to `PHP`) and `profiles.timezone` (defaulting to `Asia/Manila`).
* **MVP Scope:** Manual transaction entry & editing, multi-wallet support (`cash`, `bank`, `e_wallet`, `credit_card`) with archive/restore, atomic transfer create/edit/delete, custom categories, monthly category budgets, SVG analytics dashboard, profile/password settings, auth recovery, and CSV export. Third-party bank syncing and receipt OCR are deferred to v2.

---

## 2. Technology Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Framework** | **Next.js (App Router)** + TypeScript | Unified full-stack React framework with Server Components, Server Actions, and Route Handlers. |
| **Backend & DB** | **Supabase (PostgreSQL)** | Managed ACID-compliant PostgreSQL with built-in Auth, PostgREST API, and Row-Level Security. |
| **Auth & SSR** | **Supabase Auth** + **`@supabase/ssr`** | Cookie-based SSR session management with automatic JWT forwarding to PostgreSQL RLS. |
| **Migrations & Types** | **Supabase CLI** | Version-controlled SQL migrations (`supabase/migrations/`) and auto-generated TypeScript DB types. |
| **Styling & UI** | **Tailwind CSS v4** + Zero-Dependency Custom UI Primitives & Inline SVGs | Lightweight, accessible, flat hairline UI (`FinanceChrome`, `ToastProvider`, native `<dialog>`) with zero external UI/icon bundle overhead. |
| **Charts** | **Zero-Dependency Inline SVG Charts** (`CashflowCharts.tsx`) | Fast, SSR-safe category donut and 6-month income-vs-expense bar charts without heavy client charting libraries. |
| **Validation** | **Zod** | Runtime schema validation for all Server Action inputs, query parameters, and forms. |
| **Testing** | **Vitest** + **PostgreSQL RLS Audit (`rls_audit.sql`)** | Fast unit, mocked Server Action, export route, and proxy tests plus transactional two-user database RLS verification. |
| **Deployment** | **Vercel** + **Supabase Cloud** | Zero-config CI/CD with managed PostgreSQL and global edge routing. |

---

## 3. High-Level System Architecture

With Supabase, the database itself serves as the primary security boundary via RLS, while Next.js handles SSR cookie refresh, Zod validation, and UI orchestration.

```text
┌──────────────────────────────────────────────────────────────────────┐
│ 1. CLIENT LAYER (Next.js Client Components + Inline SVG Charts)      │
│    - Native <dialog> modals, filters, SVG charts, and flat toasts    │
│    - Formats integer minor units -> locale currency strings          │
└─────────────────────────────────┬────────────────────────────────────┘
                                  │ Server Actions + Zod Validation
                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│ 2. NEXT.JS SERVER LAYER (src/proxy.ts + Server Components + Actions) │
│    - src/proxy.ts refreshes auth cookies via getClaims()             │
│    - Server Components read data via @supabase/ssr server client     │
│    - Server Actions verify getUser() before executing writes         │
│    - Route Handler streams RFC-4180 CSV exports                      │
└─────────────────────────────────┬────────────────────────────────────┘
                                  │ Authenticated JWT (Cookie -> PostgREST)
                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│ 3. SUPABASE BACKEND (Auth + PostgREST + PostgreSQL)                  │
│    - Row-Level Security (RLS) enforces (select auth.uid()) = user_id │
│    - SECURITY INVOKER RPCs handle transfers & monthly aggregations   │
│    - Triggers auto-provision user profiles & default wallets         │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 4. Recommended Folder Structure

```text
my-app/
├── supabase/
│   ├── config.toml                # Local Supabase CLI configuration (project_id = "kuenta")
│   ├── seed.sql                   # Default system preset categories (also seeded in 0005 migration)
│   └── migrations/
│       ├── 0001_initial_schema.sql
│       ├── 0002_rpc_functions.sql
│       ├── 0003_security_hardening.sql
│       ├── 0004_performance_and_integrity.sql
│       └── 0005_mvp_completeness_and_hardening.sql
├── src/
│   ├── proxy.ts                   # Next.js SSR session refresh, ?next= preservation, auth bounce
│   ├── app/
│   │   ├── page.tsx               # Public landing page
│   │   ├── login/                 # Sign-in page (?next= aware)
│   │   ├── signup/                # Sign-up page with resend verification
│   │   ├── forgot-password/       # Password reset request flow
│   │   ├── reset-password/        # Recovery password update flow
│   │   ├── auth/callback/route.ts # Allowlisted-origin OAuth / OTP / recovery callback
│   │   ├── dashboard/             # Overview, active & archived wallets, budgets preview, charts
│   │   ├── transactions/          # Filterable, paginated ledger + CSV export trigger
│   │   ├── budgets/               # Monthly category budgets & runway bars
│   │   ├── settings/              # Profile preferences, custom categories CRUD, account security
│   │   ├── error.tsx / global-error.tsx / not-found.tsx
│   │   └── api/
│   │       └── transactions/
│   │           └── export/
│   │               └── route.ts   # Keyset-paginated RFC-4180 CSV export (+ Counterpart Wallet)
│   ├── actions/
│   │   ├── accounts.ts            # Server Actions: create, rename, archive/restore wallets
│   │   ├── categories.ts          # Server Actions: custom category create, update, delete
│   │   ├── transactions.ts        # Server Actions: create/update/delete tx + atomic transfers
│   │   ├── budgets.ts             # Server Actions: upsert & delete monthly budgets
│   │   └── profile.ts             # Server Action: update display currency & IANA timezone
│   ├── components/
│   │   ├── ui/                    # FinanceChrome (AppHeader, MonthStepper, BudgetRunwayBar, etc.) & ToastProvider
│   │   ├── auth/                  # AuthForm (sign-in, sign-up, resend confirmation)
│   │   ├── dashboard/             # WalletGrid (active + archived restore), CashflowCharts (SVG)
│   │   ├── transactions/          # QuickAddModal / TransactionEntryDialog, LedgerTable, ExportCsvButton
│   │   ├── budgets/               # BudgetList
│   │   └── settings/              # ProfileSettingsForm, CategoryManager, PasswordSettingsForm
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts          # createBrowserClient() for Client Components
│   │   │   └── server.ts          # createServerClient() for Server Components & Actions
│   │   ├── money.ts               # Minor-to-major formatting, MAX_MONETARY_MINOR, curated currencies
│   │   ├── dates.ts               # Timezone-safe month bounds & datetime-local conversion
│   │   ├── csv.ts                 # RFC-4180 quoting & formula-injection neutralization
│   │   ├── db-errors.ts           # PostgreSQL SQLSTATE -> safe "wallet" copy mapper
│   │   ├── transfer-helpers.ts    # Counterpart wallet lookup & display title helpers
│   │   ├── transaction-filters.ts # Shared PostgREST filter, sort & keyset cursor builders
│   │   ├── auth-redirect.ts       # Safe relative next-path validator
│   │   └── validators/finance.ts  # Zod schemas for accounts, transactions, transfers, budgets, categories, profile
│   └── types/
│       └── database.types.ts      # Typed Supabase schema & RPC definitions
├── tests/
│   ├── unit/                      # Vitest suites: finance, actions, export-route, proxy
│   └── security/rls_audit.sql     # Two-user transactional RLS & RPC isolation audit
├── vitest.config.ts
├── .env.local.example
├── package.json
└── tsconfig.json
```

---

## 5. Database Design, RLS & RPC Functions (PostgreSQL)

### 5.1 Core Tables & Constraints (`supabase/migrations/0001_initial_schema.sql`)

```sql
-- Enums
CREATE TYPE account_type AS ENUM ('cash', 'bank', 'e_wallet', 'credit_card');
CREATE TYPE category_type AS ENUM ('expense', 'income');
CREATE TYPE transaction_type AS ENUM ('expense', 'income', 'transfer');

-- 1. User Profiles (1:1 with auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  currency_code CHAR(3) NOT NULL DEFAULT 'PHP',
  timezone TEXT NOT NULL DEFAULT 'Asia/Manila',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Accounts / Wallets
CREATE TABLE public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type account_type NOT NULL,
  initial_balance_minor BIGINT NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Categories (NULL user_id = read-only system presets)
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type category_type NOT NULL,
  icon TEXT NOT NULL DEFAULT 'tag',
  color TEXT NOT NULL DEFAULT '#64748b',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, name, type)
);

-- 4. Transactions Ledger
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  type transaction_type NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  transfer_group_id UUID,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Monthly Category Budgets
CREATE TABLE public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  month CHAR(7) NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  limit_minor BIGINT NOT NULL CHECK (limit_minor > 0),
  alert_threshold_pct INT NOT NULL DEFAULT 80 CHECK (alert_threshold_pct BETWEEN 1 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, category_id, month)
);

-- Performance Indexes
CREATE INDEX idx_accounts_user_id ON public.accounts(user_id);
CREATE INDEX idx_categories_user_id ON public.categories(user_id);
CREATE INDEX idx_transactions_user_occurred ON public.transactions(user_id, occurred_at DESC);
CREATE INDEX idx_transactions_user_category ON public.transactions(user_id, category_id, occurred_at);
CREATE INDEX idx_transactions_user_account ON public.transactions(user_id, account_id);
CREATE INDEX idx_budgets_user_month ON public.budgets(user_id, month);
```

### 5.2 Auto-Provisioning Signup Trigger

Automatically creates a `profiles` row and a default `"Cash"` wallet whenever a new user signs up via Supabase Auth:

```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id);
  INSERT INTO public.accounts (user_id, name, type, initial_balance_minor)
  VALUES (NEW.id, 'Cash', 'cash', 0);
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

### 5.3 Row-Level Security (RLS) Policies

Using `(select auth.uid())` ensures PostgreSQL evaluates the user ID once per statement rather than per row.

```sql
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY "Users manage own profile" ON public.profiles
  FOR ALL USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

-- Accounts
CREATE POLICY "Users manage own accounts" ON public.accounts
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- Categories (Read system presets + own; write own only)
CREATE POLICY "Users read preset and own categories" ON public.categories
  FOR SELECT USING (user_id IS NULL OR (select auth.uid()) = user_id);

CREATE POLICY "Users manage own categories" ON public.categories
  FOR INSERT WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Users update own categories" ON public.categories
  FOR UPDATE USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Users delete own categories" ON public.categories
  FOR DELETE USING ((select auth.uid()) = user_id);

-- Transactions
CREATE POLICY "Users manage own transactions" ON public.transactions
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- Budgets
CREATE POLICY "Users manage own budgets" ON public.budgets
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
```

### 5.4 PostgreSQL RPC Functions & Integrity Triggers

Read RPCs are declared `SECURITY INVOKER` so every query automatically respects the caller's RLS policies; multi-row atomic transfer mutations use hardened `SECURITY DEFINER` RPCs with explicit `auth.uid()` checks, deterministic row locking, and `SET search_path = ''`.

1. **`get_account_balances()`** (`SECURITY INVOKER`) — Computes live balances for all non-archived wallets (`initial_balance_minor + SUM(income) - SUM(expense)`).
2. **`get_archived_account_balances()`** (`SECURITY INVOKER`) — Computes live balances for archived wallets so `/dashboard` can show archived balances and restore controls.
3. **`create_transfer(p_from_account, p_to_account, p_amount_minor, p_occurred_at, p_note)`** (`SECURITY DEFINER`) — Atomically inserts both legs of a wallet-to-wallet transfer sharing a `transfer_group_id`.
4. **`update_transfer(p_transfer_group_id, p_from_account, p_to_account, p_amount_minor, p_occurred_at, p_note)`** (`SECURITY DEFINER`) — Atomically updates both legs of an existing transfer, allowing an already-archived leg wallet to stay selected while blocking switches to other archived wallets.
5. **`delete_transfer(p_transfer_group_id)`** (`SECURITY DEFINER`) — Atomically deletes both legs of a transfer owned by the caller.
6. **`get_monthly_budget_summary(p_month TEXT)`** (`SECURITY INVOKER`) — Converts `p_month` (`YYYY-MM`) into exact UTC bounds using `profiles.timezone`, aggregates only `expense` rows (excluding transfers), joins against `budgets`, and orders by urgency (`percent_used DESC, category_name ASC`).
7. **`get_monthly_cashflow(p_months INT, p_end_month TEXT)`** & **`get_category_spend(p_month TEXT)`** (`SECURITY INVOKER`) — Timezone-aware monthly income/expense series and category spend breakdowns for dashboard SVG charts.
8. **Integrity constraints & triggers (`0005_mvp_completeness_and_hardening.sql`):** Idempotent seeding of the 15 system preset categories, `profiles_currency_code_check` (`^[A-Z]{3}$`), `trg_prevent_category_type_change` (immutable `categories.type`), and composite ledger sort index `idx_transactions_user_occurred_sort (user_id, occurred_at DESC, created_at DESC, id DESC)`.

---

## 6. Data Access & Server Actions Architecture

Instead of building a full REST API layer for standard CRUD, leverage Next.js App Router patterns directly with Supabase:

| Operation | Pattern | Implementation Details |
| :--- | :--- | :--- |
| **Reads (Pages & Dashboards)** | **Server Components** | Instantiate `createClient()` from `src/lib/supabase/server.ts` and query tables or `.rpc()` directly. RLS filters rows automatically. |
| **Writes (Forms & Mutations)** | **Server Actions (`src/actions/*.ts`)** | Validate payload with Zod -> verify `await supabase.auth.getUser()` -> execute `.insert()`, `.update()`, `.delete()`, or `.rpc()` -> call `revalidatePath('/dashboard')`. |
| **CSV Export** | **Route Handler (`GET /api/transactions/export`)** | Verify `getUser()`, query filtered transactions under RLS, sanitize against CSV formula injection, and return a `text/csv` attachment. |

### Standard Action Result Shape

```ts
export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> };
```

---

## 7. Core Business Logic Rules

### 7.1 Money Precision

* **Storage:** Always `BIGINT` in minor units (e.g., `15050` = `150.50`), capped per single entry at `MAX_MONETARY_MINOR` (`1,000,000,000,000` minor units / 10 billion major units) so aggregate sums never overflow `Number.MAX_SAFE_INTEGER`.
* **Input Parsing:** Validate decimal strings (including comma-grouped thousands) via string splitting + `BigInt` math in `parseMoneyToMinor()` with zero IEEE-754 floating-point drift.
* **Display:** Format exclusively at the UI boundary using `formatMoney()` (`Intl.NumberFormat` + `resolveSafeCurrencyCode()` fallback to `PHP`) with the user's `profiles.currency_code`.

### 7.2 Atomic Transfers Between Accounts

* Transfers create two linked rows sharing a `transfer_group_id` UUID (outflow from source wallet, inflow to destination wallet) inside the `create_transfer` RPC.
* Deleting a transfer deletes both rows sharing that `transfer_group_id`.
* Rows with `transfer_group_id IS NOT NULL` are excluded from **Income vs. Expense** analytics and **Budget** calculations so moving money between your own wallets never inflates spending.

### 7.3 Budget Threshold Evaluation

For each budget in a given `YYYY-MM`:
* `percent_used = (spent_minor / limit_minor) * 100`
* **Status Badges:**
  * `OK`: `percent_used < alert_threshold_pct`
  * `WARNING`: `percent_used >= alert_threshold_pct && percent_used < 100`
  * `EXCEEDED`: `percent_used >= 100`

### 7.4 Timezone-Safe Month Boundaries

Never slice months using naive UTC dates. Compute exact `[month_start, month_end)` timestamps in PostgreSQL using `AT TIME ZONE profiles.timezone` before filtering `occurred_at`.

---

## 8. Security & Session Management Model

1. **Environment Keys & Redirect Origins:** Use `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_SITE_URL`. Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser. `/auth/callback` strictly validates redirect origins against `NEXT_PUBLIC_SITE_URL` or an explicit production host allowlist (`VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `ALLOWED_REDIRECT_HOSTS`) and ignores arbitrary `x-forwarded-host` headers.
2. **SSR Session Refresh (`src/proxy.ts`):** Call `supabase.auth.getClaims()` inside `src/proxy.ts`, protect `/dashboard`, `/transactions`, `/budgets`, and `/settings` (preserving safe `?next=` redirects), bounce authenticated users away from `/login` and `/signup` (while allowing `/reset-password` and `/`), and always return the mutated `supabaseResponse` so auth cookies stay refreshed across Server Components.
3. **Server Auth Verification & Safe Errors:**
   * Use **`getClaims()`** in `proxy.ts` and Server Components to verify JWT signatures locally without an extra Auth-server round-trip.
   * Use **`getUser()`** inside Server Actions and Route Handlers before writes to ensure revoked or signed-out sessions are rejected.
   * Map raw PostgreSQL errors through `src/lib/db-errors.ts` (`mapDbError`) so internal constraint/table names are never exposed to the UI.
   * **Never** trust `getSession()` on the server for authorization decisions.
4. **CSV Injection Protection & Limits:** Prefix any exported CSV cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote (`'`), resolve `Counterpart Wallet` for transfer rows, paginate via keyset cursors, and reject exports exceeding `50,000` rows with HTTP `413`.

---

## 9. Phased Implementation Roadmap

### Phase 1: Project Scaffold, Supabase Auth & Schema
* **Deliverable:** Working Next.js + Supabase repository with cookie-based SSR auth, SQL migrations applied, RLS active on all tables, and generated TypeScript types.
* **Acceptance Criteria:** A user can register and sign in, automatically receives a `profiles` row and `"Cash"` wallet via trigger, stays logged in across reloads via `proxy.ts`, and is redirected to `/login` when visiting `/dashboard` unauthenticated.

| Task | Execution | Dependency |
| :--- | :--- | :--- |
| 1.1 Create Supabase project and scaffold Next.js TypeScript app with `@supabase/supabase-js`, `@supabase/ssr`, and `zod` | Sequential | None |
| 1.2 Configure `.env.local`, `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, and `src/proxy.ts` | Sequential | 1.1 |
| 1.3 Write `0001_initial_schema.sql` (tables, indexes, signup trigger, RLS policies) and `seed.sql` (preset categories) | Parallel with 1.2 | 1.1 |
| 1.4 Push migration, generate `src/types/database.types.ts` via Supabase CLI, and wire Login/Sign-Up pages | Sequential | 1.2, 1.3 |

### Phase 2: Core Wallets, Ledger & Atomic Transfers
* **Deliverable:** Full CRUD for wallets, custom categories, and transactions, plus atomic wallet-to-wallet transfers with live balances.
* **Acceptance Criteria:** Adding, editing, or deleting a transaction immediately updates the wallet's balance via `get_account_balances()`; creating a transfer updates both wallets atomically.

| Task | Execution | Dependency |
| :--- | :--- | :--- |
| 2.1 Build Zod schemas and `money.ts` helpers (`formatMoney`, `parseMoneyToMinor`) | Parallel | 1.4 |
| 2.2 Write `0002_rpc_functions.sql` for `get_account_balances()` and `create_transfer(...)` and regenerate DB types | Parallel with 2.1 | 1.4 |
| 2.3 Implement Server Actions (`accounts.ts`, `categories.ts`, `transactions.ts`) enforcing `getUser()` before writes | Sequential | 2.1, 2.2 |
| 2.4 Build Wallet Cards UI, Quick-Add Transaction/Transfer modal, and paginated/filterable Ledger table | Sequential | 2.3 |

### Phase 3: Budgeting Engine, Analytics & CSV Export
* **Deliverable:** Monthly category budgets with threshold badges, cashflow charts, and CSV export.
* **Acceptance Criteria:** Budget bars reflect only `expense` rows (excluding transfers) inside the user's local month boundary; exported CSV matches active ledger filters.

| Task | Execution | Dependency |
| :--- | :--- | :--- |
| 3.1 Add `get_monthly_budget_summary(p_month)` and monthly cashflow aggregation RPCs | Sequential | 2.2 |
| 3.2 Implement `budgets.ts` Server Actions and `/api/transactions/export` Route Handler | Parallel with 3.3 | 3.1 |
| 3.3 Build Budget Progress Bars UI and Dashboard Charts (category donut + monthly income vs. expense via Recharts) | Parallel with 3.2 | 3.1 |
| 3.4 Connect month selector across dashboard summary cards, charts, and budget progress views | Sequential | 3.2, 3.3 |

### Phase 4: RLS Security Verification, Testing & Deployment
* **Deliverable:** Verified cross-user RLS isolation, automated unit tests, polished UX states, and live production deployment.
* **Acceptance Criteria:** User B receives zero rows and permission errors when attempting to read or mutate User A's records directly; unit tests and `npm run build` pass cleanly on Vercel.

| Task | Execution | Dependency |
| :--- | :--- | :--- |
| 4.1 Write Vitest unit tests for currency math, budget threshold states, and Zod schemas | Parallel | 3.2 |
| 4.2 Run a two-user RLS security audit across `SELECT`, `INSERT`, `UPDATE`, `DELETE`, and RPC calls | Parallel with 4.1 | 3.2 |
| 4.3 Add loading skeletons, empty states, optimistic UI feedback, and toast notifications | Parallel with 4.1 | 3.4 |
| 4.4 Deploy to Vercel, link Supabase env vars, and configure production Auth Redirect URLs | Sequential | 4.1, 4.2, 4.3 |

---

## 10. Risk Register & Future v2 Roadmap

### Key Engineering Risks & Mitigations

* **Unprotected Tables or Misused `getSession()`:** Mitigated by requiring `ENABLE ROW LEVEL SECURITY` in every table migration and restricting server auth checks to `getClaims()` (reads) and `getUser()` (writes).
* **Random Sign-Outs from Misconfigured `proxy.ts`:** Mitigated by centralizing session refresh in `src/proxy.ts` and always returning `supabaseResponse` intact.
* **Transfer Double-Counting:** Mitigated by tagging both legs with `transfer_group_id` and excluding them inside `get_monthly_budget_summary`.
* **Timezone Month-Boundary Drift:** Mitigated by storing `TIMESTAMPTZ` and computing month bounds using `profiles.timezone` inside PostgreSQL.

### Planned v2 Enhancements (Post-MVP)

* **Recurring Transactions:** Scheduled Supabase Edge Function / `pg_cron` job to auto-log rent, subscriptions, and salaries.
* **Savings Goals:** Dedicated target buckets with progress tracking.
* **CSV Import:** Bank statement upload with column mapping and duplicate detection.
* **Multi-Currency Wallets:** Exchange-rate snapshots stored per transaction for users holding multiple currencies.