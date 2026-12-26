# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Philippines-based individuals managing day-to-day personal finances across multiple money sources — cash on hand, local bank accounts, e-wallets (such as GCash and Maya), and credit cards.

## Product Purpose

**Kuenta** is a personal expense tracking and budgeting web app that gives users accurate, real-time balances across all their wallets, fast manual transaction logging, and monthly category budget guardrails so they always know where their money stands before spending.

Success means a user can log an expense or transfer in seconds on mobile, trust their wallet totals to the centavo without double-counted transfers, and spot budget pressure early in the month on either phone or laptop.

## Positioning

Unlike brittle bank-synced trackers (which break frequently or miss local cash and e-wallet flows) and manual spreadsheets (which are slow on mobile and error-prone), Kuenta combines frictionless manual entry with database-enforced ledger accuracy: integer minor-unit PHP math, atomic wallet-to-wallet transfers excluded from spending analytics, and timezone-accurate monthly budgets in `Asia/Manila`.

## Operating Context

- **On-the-go mobile logging:** Quick expense, income, and transfer entry right after a transaction on mobile viewports.
- **Laptop review & reconciliation:** Reviewing multi-wallet balances, filtering the ledger, inspecting monthly category budgets and cashflow charts, and exporting filtered transactions to CSV for monthly reviews.
- **Public entry + authenticated workspace:** A public landing page at `/` introduces Kuenta and routes users into sign-in/sign-up and the protected app workspace.

## Capabilities and Constraints

- **Architecture & codebase:** Existing Next.js 16 (App Router, TypeScript, Tailwind CSS v4) scaffold in `my-app/`, planned with Supabase (PostgreSQL, Auth, `@supabase/ssr`, Row-Level Security, `SECURITY INVOKER` RPCs), shadcn/ui, Lucide Icons, Recharts, Zod, Vitest, and Playwright as defined in `architecture.md`.
- **Financial precision:** All monetary values are stored as integer minor units (`BIGINT` centavos/cents) and formatted at the UI boundary via `Intl.NumberFormat`. Default currency is `PHP` (`₱`, configurable via `profiles.currency_code`) and default timezone is `Asia/Manila` (`profiles.timezone`).
- **Wallets:** Four wallet types (`cash`, `bank`, `e_wallet`, `credit_card`), with a default `"Cash"` wallet auto-provisioned on signup and live balances computed via `get_account_balances()`.
- **Atomic transfers:** Wallet-to-wallet transfers create two linked rows sharing a `transfer_group_id` via `create_transfer` RPC and are excluded from income/expense analytics and budget calculations.
- **Monthly category budgets:** Scoped per `YYYY-MM` in the user's local timezone with three threshold states: normal (`<80%`), warning (`80–99%`), and exceeded (`>=100%`), with configurable `alert_threshold_pct` (default `80`).
- **Categories, analytics & export:** System preset categories plus user custom categories (`expense` and `income`); category donut and monthly income-vs-expense charts; authenticated RFC-4180 CSV export with formula-injection protection.
- **Security model:** Database-enforced multi-tenant isolation via PostgreSQL RLS (`(select auth.uid()) = user_id`), `getClaims()` for SSR reads, and `getUser()` before writes.
- **Deferred to v2 (out of MVP scope):** Third-party bank syncing, receipt OCR, recurring transactions, savings goals, CSV import, and multi-currency wallets.
- **Terminology:** Use **"Wallets"** as the primary user-facing UI term instead of "Accounts" (even where the database table is `public.accounts`).

## Brand Commitments

- **Product name:** **Kuenta** (from Tagalog *kuwenta* — tally, account, reckoning).
- **Binding design constraints (volunteered):**
  - Minimalist, high-contrast financial UI with crisp whitespace and zero nested-card clutter.
  - All currency amounts use PHP (`₱`) formatted from minor units with tabular numerals (`font-variant-numeric: tabular-nums`) so decimals align vertically.
  - Clear visual hierarchy for wallets (cash, bank, e-wallet, credit card), ledger rows, and monthly budget thresholds (`<80%` normal, `80–99%` warning, `>=100%` exceeded).
  - Must stay scannable and comfortable on both laptop screens and mobile viewports.
- **Undecided:** Logo/mark assets and brand voice guidelines are not yet created.

## Evidence on Hand

- `architecture.md`: Complete technical specification, PostgreSQL schema, RLS policies, RPC design, business rules, and 4-phase implementation roadmap.
- `my-app/`: Default Next.js 16.5.3 + Tailwind CSS v4 starter scaffold (no product UI, Supabase migrations, or domain code built yet).
- **Absences (do not fabricate):** No real user testimonials, customer counts, press mentions, performance benchmarks, screenshots, or brand/logo image assets exist yet.

## Product Principles

1. **Centavo-exact honesty:** Store integer minor units, separate transfers from spending, and respect local `Asia/Manila` month boundaries so every number can be trusted.
2. **Low-friction manual discipline:** Manual entry works only when logging a transaction takes seconds on mobile or by keyboard on laptop.
3. **Budget clarity before spending:** Surface wallet balances and monthly threshold headroom (`<80%`, `80–99%`, `>=100%`) clearly without clutter.
4. **Database-enforced privacy:** User data isolation is guaranteed by PostgreSQL RLS, not UI convention.

## Accessibility & Inclusion

- Target **WCAG AA** contrast and accessibility compliance across all surfaces.
- Support **full keyboard workflows**, including quick transaction entry and navigation without a mouse.
- Ensure budget threshold states (`<80%`, `80–99%`, `>=100%`) remain legible and distinguishable without relying on color alone.
