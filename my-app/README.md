# Kuenta

Personal expense tracking, multi-wallet balance management, and monthly category budgeting built with Next.js 16 (App Router), TypeScript, Tailwind CSS v4, and Supabase PostgreSQL.

## Environment Setup

Copy `.env.local.example` to `.env.local` and provide your Supabase project values:

```bash
cp .env.local.example .env.local
```

Required variables: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

## Scripts

Run from `my-app/`:

```bash
npm run dev    # Start local Next.js dev server (http://localhost:3000)
npm test       # Run unit tests (Node test runner)
npm run lint   # Run ESLint
npm run build  # Build production bundle
```

## App Structure (`src/app/`)

- `/` — Public landing page
- `/login`, `/signup`, `/auth/callback` — Supabase Auth flows
- `/dashboard` — Net worth overview, active wallets, monthly budgets preview, and cashflow charts
- `/transactions` — Filterable, paginated transaction ledger and `/api/transactions/export` CSV export
- `/budgets` — Monthly category budget limits, 80% alert thresholds, and utilization runway bars
