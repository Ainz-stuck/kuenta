# Kuenta

Personal expense tracking, multi-wallet balance management, and monthly category budgeting built with Next.js 16 (App Router), TypeScript, Tailwind CSS v4, and Supabase PostgreSQL.

## Environment Setup

Copy `.env.local.example` to `.env.local` and provide your Supabase project values:

```bash
cp .env.local.example .env.local
```

Required variables:
- `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Your Supabase publishable (anon) key
- `NEXT_PUBLIC_SITE_URL` — Canonical app origin used by `/auth/callback` redirects (e.g. `http://localhost:3000` locally, or your production Vercel URL)

## Scripts

Run from `my-app/`:

```bash
npm run dev        # Start local Next.js dev server (http://localhost:3000)
npm test           # Run unit, action, route, and proxy tests (Vitest)
npm run test:watch # Run Vitest in watch mode
npm run lint       # Run ESLint
npx tsc --noEmit   # Run TypeScript type check
npm run build      # Build production bundle
```

## Database Migrations & RLS Security Audit

SQL migrations live in `supabase/migrations/` (`0001` through `0006`, including idempotent preset category seeding, immutable category types, case-insensitive & preset-conflict uniqueness guards, custom category usage counts RPC, archived wallet balance RPC, and atomic transfer updates).

To verify two-user Row-Level Security isolation and RPC invariants against a PostgreSQL / Supabase database (runs inside a single rolled-back transaction — safe to re-run):

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/security/rls_audit.sql
```

You can also execute `tests/security/rls_audit.sql` directly in the Supabase SQL Editor.

## App Structure (`src/app/`)

- `/` — Public landing page
- `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/auth/callback` — Supabase Auth and password recovery flows
- `/dashboard` — Net worth overview, active & archived wallets, monthly budgets preview, and SVG cashflow charts
- `/transactions` — Filterable, paginated transaction ledger, create/edit entries & transfers, and `/api/transactions/export` CSV export
- `/budgets` — Monthly category budget limits, configurable alert thresholds, and utilization runway bars
- `/settings` — Display currency & IANA timezone preferences, custom category management, and password security
