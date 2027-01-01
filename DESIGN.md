---
name: Kuenta
description: Minimalist, high-contrast Philippine personal finance UI anchored in crisp optical whitespace, tabular PHP precision, and hairline structure.
colors:
  mint-ink: "#064e3b"
  mint-ink-hover: "#065f46"
  deep-jade-dark: "#042f2e"
  warm-paper: "#fafaf9"
  optical-paper: "#ffffff"
  shell-ground: "#fafafa"
  banknote-ink: "#09090b"
  graphite-secondary: "#52525b"
  hairline-rule: "#e4e4e7"
  control-border: "#d4d4d8"
  threshold-ok: "#065f46"
  threshold-ok-bg: "#ecfdf5"
  threshold-warning: "#d97706"
  threshold-warning-bg: "#fffbeb"
  threshold-exceeded: "#b91c1c"
  threshold-exceeded-bg: "#fef2f2"
  transfer-neutral: "#52525b"
  transfer-neutral-bg: "#f4f4f5"
typography:
  hero-balance:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
    fontFeature: "'tnum'"
  page-title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  section-heading:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  row-primary:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.45
    fontFeature: "'tnum'"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  micro-label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
rounded:
  xs: "2px"
  sm: "4px"
  md: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  band: "40px"
components:
  button-primary:
    backgroundColor: "{colors.mint-ink}"
    textColor: "{colors.optical-paper}"
    typography: "{typography.row-primary}"
    rounded: "{rounded.sm}"
    padding: "8px 14px"
  button-primary-hover:
    backgroundColor: "{colors.mint-ink-hover}"
  button-secondary:
    backgroundColor: "{colors.optical-paper}"
    textColor: "{colors.banknote-ink}"
    typography: "{typography.row-primary}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  input-field:
    backgroundColor: "{colors.optical-paper}"
    textColor: "{colors.banknote-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  badge-ok:
    backgroundColor: "{colors.threshold-ok-bg}"
    textColor: "{colors.mint-ink}"
    rounded: "{rounded.xs}"
    padding: "2px 6px"
  badge-warning:
    backgroundColor: "{colors.threshold-warning-bg}"
    textColor: "{colors.threshold-warning}"
    rounded: "{rounded.xs}"
    padding: "2px 6px"
  badge-exceeded:
    backgroundColor: "{colors.threshold-exceeded-bg}"
    textColor: "{colors.threshold-exceeded}"
    rounded: "{rounded.xs}"
    padding: "2px 6px"
  badge-transfer:
    backgroundColor: "{colors.transfer-neutral-bg}"
    textColor: "{colors.transfer-neutral}"
    rounded: "{rounded.xs}"
    padding: "2px 6px"
---

# Design System: Kuenta

## Overview

**Creative North Star: "BSP Mint Slip"**

Kuenta takes its quiet authority from the precision of a fresh Bangko Sentral mint slip and high-contrast financial statements — without turning the interface into a skeuomorphic paper costume. Philippines-based users log cash, bank, e-wallet (GCash/Maya), and credit card transactions outdoors in bright daylight on mobile and reconcile monthly budgets on laptops indoors. That physical scene mandates a **light-first, high-contrast polarity** (`color-scheme: light`, dark mode deferred post-MVP) so every peso and centavo reads instantaneously without glare.

Materially, the interface rejects nested card-inside-card stacks and decorative gradients. Structure comes from a warm-paper page canvas (`#fafaf9`), crisp optical-white content panels (`#ffffff`, `rounded-md border border-zinc-200/90 shadow-[0_1px_2px_rgba(9,9,11,0.03)]`), deep banknote-ink typography (`#09090b`), a single committed deep-jade accent (`#064e3b`) paired with a `#042f2e` editorial contrast surface on `/` and desktop auth screens, and crisp 1px hairline rules (`#e4e4e7`) inside panels. Its signature move is the **Inline Budget Runway Bar**: every monthly category row pairs right-aligned tabular PHP spent/limit figures with a razor-thin proportional track marked with an explicit threshold tick (default 80%) and a non-color status badge (`OK`, `Warning`, `Exceeded`).

- **Imagery stance:** Data and uniform inline SVG iconography (`strokeWidth={1.75}`, `aria-hidden="true"`) carry workspace views; no decorative illustrations, stock photos, or emoji standing in for icons.
- **Motion grammar:** Authenticated workspace routes (`/dashboard`, `/transactions`, `/budgets`, `/settings`) import **zero GSAP** and use fast, state-driven CSS transitions (`150ms–220ms`, `duration-300 ease-out` on runway bars, `@starting-style` `<dialog>` fade, `active:scale-[0.98]` button tactility). The public landing page (`/`) uses GSAP `ScrollTrigger` wrapped in `gsap.matchMedia()` (`prefers-reduced-motion: no-preference`) so reduced-motion users see every chapter at full opacity with zero scroll pinning.

**Key Characteristics:**
- Light-first warm-paper ground (`#fafaf9`) with crisp optical-white hairline panels (`#ffffff`), sticky frosted top bar (`bg-white/85 backdrop-blur-md`), and high-contrast banknote-ink figures (`#09090b`).
- Zero nested-card clutter; 1px structural hairlines (`#e4e4e7`) separate rows inside panels and generous band spacing (`40px`) separates sections.
- Single committed deep-jade accent (`#064e3b` / `#065f46`), one deep-jade dark contrast band (`#042f2e`) on `/` and the split-screen `AuthShell`, and unified `red` (`#b91c1c`) for exceeded/negative/destructive states (never mixed `rose` vs `red`).
- Strict vertical decimal alignment of all PHP (`₱`) amounts via `formatMoney` + `tabular-nums`.
- Unified keyboard focus ring (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2`).

## Colors

Restrained neutral architecture anchored by a single committed deep-jade accent, reserving chromatic hues exclusively for primary action, active navigation, and financial/threshold states.

### Primary
- **Mint Ink** (`#064e3b`, Tailwind `emerald-900`): Primary action buttons (`Quick add`, form submits), brand mark, active navigation tint (`bg-emerald-900/[0.08] text-emerald-950`), and caret.
- **Mint Ink Hover** (`#065f46`, Tailwind `emerald-800`): Primary button hover, focus ring (`ring-emerald-800`), inflow text, and healthy budget runway fill.
- **Deep Jade Dark** (`#042f2e`): High-contrast dark editorial surface used exclusively on the landing page transfer walkthrough chapter and the desktop right-hand panel of `AuthShell` (paired with `#ffffff` and `emerald-200` text).

### Neutral
- **Warm Paper** (`#fafaf9`, `bg-[#fafaf9]`): Root page ground across the application so crisp `#ffffff` panels read cleanly without heavy shadows.
- **Optical Paper** (`#ffffff`, `bg-white`): Primary content panels, form surfaces, and sticky frosted header (`bg-white/85 backdrop-blur-md`).
- **Shell Ground** (`#fafafa`, `bg-zinc-50`): Subtle table headers, form sub-bands, and icon chips.
- **Banknote Ink** (`#09090b`, `text-zinc-950`): Headings, wallet names, and primary PHP amounts.
- **Graphite Secondary** (`#52525b`, `text-zinc-600`): WCAG AA-compliant secondary metadata, dates, captions, and inactive nav links (never lighter than `zinc-600` for body/metadata text on white).
- **Hairline Rule** (`#e4e4e7`, `border-zinc-200`) & **Control Border** (`#d4d4d8`, `border-zinc-300`): Structural 1px dividers and interactive input/button borders.

### Semantic & Budget Thresholds
- **Threshold Normal (`<80%`) & Inflow** (`#065f46` on `#ecfdf5`, `emerald-800` / `emerald-50`): Healthy budget headroom and positive cashflow inflows (`OK` badge + check icon).
- **Threshold Warning (`80–99%`)** (`#d97706` bar / `#451a03` text on `#fffbeb`, `amber-600` / `amber-950` / `amber-50`): Approaching monthly limit (`Warning` badge + triangle icon + 80% tick).
- **Threshold Exceeded (`>=100%`), Negative & Destructive** (`#b91c1c` bar/text on `#fef2f2`, `red-700` / `red-900` / `red-50`): Exceeded budgets, negative balances, inline errors, and destructive confirmations (`Exceeded` badge + alert circle icon). Never substitute `rose-*`.
- **Transfer Neutral** (`#52525b` on `#f4f4f5`, `zinc-600` / `zinc-100`): Atomic wallet-to-wallet transfers excluded from spending and budgets.

### Named Rules
- **The Earned Color Rule.** Never use color for decoration or inactive chrome; every chromatic pixel must signal primary action, active selection, data series, or a financial state.
- **The Threshold Legibility Rule.** Budget states (`<80%` OK, `80–99%` Warning, `>=100%` Exceeded) must always combine color with numeric percentage, icon+text `BudgetStatusBadge`, and the threshold tick mark on the runway track.

## Typography

**UI & Numeric Font:** Workhorse sans-serif `Geist` (`--font-geist-sans`) paired with `Geist Mono` (`--font-geist-mono`), both loaded via `next/font/google` in `layout.tsx`. Reserve `font-mono` sparingly for technical and locale micro-tags (`PHP`, `Asia/Manila`, `BIGINT`, `transfer_group_id`, year/email specifiers); keep all peso figures and UI copy in `Geist` with `tabular-nums`.

### Hierarchy
Fixed `rem`-based Operate-mode scale:
- **Hero Balance / Net Worth** (`600`, `1.875rem` / `text-3xl`, leading `1.15`, tracking `-0.025em`, `tabular-nums`): Unmistakable top numeric anchor on `/dashboard`.
- **Page Title** (`600`, `1.5rem` / `text-2xl`, leading `1.2`, tracking `-0.02em`): Primary view headings (`Overview`, `Ledger`, `Monthly Budgets`, `Sign in to Kuenta`).
- **Section Heading** (`600`, `1rem` / `text-base`, leading `1.4`, tracking `-0.01em`): Band landmarks (`Wallets`, `Monthly budgets`, `Spending by category`, `Recent ledger`).
- **Wallet & Row Primary** (`500`–`600`, `0.875rem` / `text-sm`, `tabular-nums`): Wallet names, category names, and right-aligned PHP amounts.
- **Body & Inputs** (`400`, `0.875rem` / `text-sm`, leading `1.5`, `1rem` on mobile touch inputs where needed to prevent iOS zoom).
- **Micro Label & Status** (`500`, `0.75rem` / `text-xs`, leading `1.35`): Metric labels, wallet type tags (`Cash`, `Bank`, `E-Wallet`, `Credit Card`), timestamps, and status badges.

### Named Rules
- **The Vertical Centavo Rule.** Every PHP (`₱`) amount, percentage, and numeric summary MUST format from integer minor units via `formatMoney` / `MoneyDisplay` with `tabular-nums` and right-align in columnar views.

## Layout

- **Unified container width:** `max-w-6xl` (`72rem`) across every header and workspace page (`/`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/dashboard`, `/transactions`, `/budgets`, `/settings`) with `px-4 sm:px-6` horizontal padding so switching routes never shifts horizontally.
- **Flat banded rhythm:** Sections sit flat on `bg-white` separated by `space-y-10` (`40px`) and 1px `border-y border-zinc-200` hairlines — never nested cards.
- **Structural responsiveness:** 4-column hairline summary bands collapse to 2-column on tablet and 1–2-column on mobile; desktop ledger `<table>` collapses to two-line hairline mobile rows below `md`; filter bars wrap cleanly without horizontal overflow.

## Elevation & Depth

- **Quiet hairline surface contrast:** Primary workspace panels sit in optical white (`#ffffff`, `rounded-md border border-zinc-200/90 shadow-[0_1px_2px_rgba(9,9,11,0.03)]`) on the warm-paper `#fafaf9` canvas, with 1px `#e4e4e7` internal hairlines and zero nested cards inside panels.
- **Transient overlay elevation:** Stronger shadow (`shadow-xl` / `shadow-lg ring-1 ring-zinc-950/5`) and dimmed backdrop (`backdrop:bg-zinc-950/42`) are reserved exclusively for the native `<dialog>` (`QuickAddModal` / `TransactionEntryDialog`) and confirmation toasts (`ToastProvider`).

## Shapes

- **Consistent corner geometry:**
  - `rounded-xs` (`2px`): Status badges, wallet type tags, and Inline Budget Runway tracks.
  - `rounded-sm` (`4px`): All buttons, inputs, selects, inline error alerts, and active nav pills.
  - `rounded-md` (`6px`): Transient `<dialog>` container only.
- **Inline Budget Runway Bar:** `h-2` track (`bg-zinc-100 ring-1 ring-inset ring-zinc-200/80`) with a vertical `w-0.5 bg-zinc-700` tick at `alert_threshold_pct`% and a `w-1 bg-red-900` right-edge overflow cap when `>=100%`.

## Components

Shared primitives live in `my-app/src/components/ui/FinanceChrome.tsx` and `my-app/src/components/ui/ToastProvider.tsx`:
- **AppHeader:** Sticky translucent (`sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md`) top bar (`max-w-6xl`) with `BrandMark`, `Kuenta` wordmark, four workspace tabs (`Overview`, `Ledger`, `Budgets`, `Settings` — preserving `?month=` across Overview/Ledger/Budgets), `rightSlot` (`Quick add` + optional month selector), and tactile server-action `Sign out` button.
- **AuthShell:** Split-screen authentication shell (`my-app/src/components/auth/AuthShell.tsx`) shared across `/login`, `/signup`, `/forgot-password`, and `/reset-password` — crisp `#ffffff` form column on the left and a desktop-only deep-jade `#042f2e` "Sample slip" brand panel on the right that collapses cleanly on mobile.
- **MoneyDisplay:** Minor-unit currency formatter (`formatMoney` + `tabular-nums`) with explicit `signMode` (`auto` | `inflow` | `outflow`) and semantic `tone` (`default` | `positive` | `negative` | `muted`).
- **StatCard:** Flat hairline metric cell (label, value slot, optional caption) used inside `border-y border-zinc-200` summary bands — no box shadow or nested borders.
- **BudgetStatusBadge & BudgetRunwayBar:** Non-color-only badge pairing uniform inline SVG icon (`check`, `warning triangle`, `alert circle`) with `OK` / `Warning` / `Exceeded` label, paired with the shared proportional runway track, threshold tick, and right-edge overflow cap.
- **TransactionTypeBadge & MonthStepper:** Shared `Expense` / `Income` / `Transfer` badge and cross-browser Prev / Month `<select>` + Year `<select>` / Next month navigator (avoiding `<input type="month">` gaps in Firefox Desktop and macOS Safari).
- **EmptyState:** Flat hairline `border-y border-zinc-200` instructive empty state with title, concise recovery copy, and optional action slot.
- **QuickAddModal / TransactionEntryDialog:** Unified native `<dialog>` for creating and editing expenses, income, and atomic transfers in the user's `profiles.timezone`, with roving-tabindex tabs, `Escape` / backdrop dismissal, Enter-to-submit, inline field errors (`role="alert"`), and safe handling of entries on archived wallets.
- **ToastProvider (`useToast`):** Zero-dependency flat hairline toast stack (`rounded-sm border bg-white`, deep-jade `#064e3b` success or `#b91c1c` error left accent bar, `role="status"` / `aria-live="polite"`, 4-second auto-dismiss, manual close button, `motion-reduce` friendly) anchored bottom-right on desktop and bottom-center on mobile.
- **Settings Workspace (`/settings`):** Uses the same flat hairline banded rhythm (`Profile Preferences` currency & timezone, `Custom Categories` CRUD with exact affected counts on inline delete confirmation + read-only preset list, and `Account Security` password update).

## Do's and Don'ts

### Do:
- **Do** format every currency value via `formatMoney` / `MoneyDisplay` (`PHP` / `₱`, `tabular-nums`, right-aligned in tables and lists).
- **Do** use **"Wallets"** across all user-facing copy (`Cash`, `Bank`, `E-Wallet`, `Credit Card`) and **"Quick add"** consistently for the primary entry trigger.
- **Do** pair color with numeric percentage, `BudgetStatusBadge`, and the threshold tick mark on every budget progress bar.
- **Do** use `red-*` (`text-red-700`, `bg-red-50`, `border-red-200`/`300`) for all negative balances, errors, exceeded states, and destructive actions.
- **Do** use `rounded-sm` on buttons/inputs/alerts, `rounded-xs` on badges/tracks, and `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2` on all interactive controls.
- **Do** ship explicit loading skeletons, instructive `EmptyState` views, disabled pending states, and accessible `role="alert"` error banners.

### Don't:
- **Don't** nest cards inside cards, add drop shadows to data panels, or add eyebrow/kicker labels above headings.
- **Don't** mix `rose-*` and `red-*` or `rounded`, `rounded-sm`, and `rounded-md` across buttons/inputs on different pages.
- **Don't** rely on color alone to signal `Warning` (`80–99%`), `Exceeded` (`>=100%`), or `Transfer` vs `Expense`/`Income`.
- **Don't** install unrequested UI/chart/icon packages when zero-dependency primitives and SVG charts already serve the product.
- **Don't** invent testimonials, user counts, or unverified metrics on `/`.
