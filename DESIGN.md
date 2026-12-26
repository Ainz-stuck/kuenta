---
name: Kuenta
description: Minimalist, high-contrast Philippine personal finance UI anchored in crisp optical whitespace, tabular PHP precision, and hairline structure.
---

<!-- SEED: established with the user before implementation; re-run /impeccable document once there's code to capture the actual tokens and components. -->

# Design System: Kuenta

## Overview

**Creative North Star: "BSP Mint Slip"**

Kuenta takes its quiet authority from the precision of a fresh Bangko Sentral mint slip and high-contrast financial statements — without ever turning the interface into a skeuomorphic paper costume. The product is an Operate-mode daily workspace first: Philippines-based users log cash, bank, e-wallet (GCash/Maya), and credit card transactions outdoors in bright daylight on mobile and reconcile monthly budgets on laptops indoors. That physical scene mandates a **light-first, high-contrast polarity** (with dark mode deferred until post-MVP) so every peso and centavo reads instantaneously without glare or squinting.

Materially, the interface rejects nested card boxes, decorative gradients, and soft gray-on-gray card stacks. Structure comes from an optical-white content canvas, deep banknote-ink typography, a single committed deep-jade/teal shell accent, and crisp 1px hairline rules that let generous whitespace carry hierarchy. Its signature move is the **Inline Budget Runway Bar**: every monthly category row pairs right-aligned tabular PHP spent/limit figures with a razor-thin proportional track marked with an explicit 80% warning tick, turning budget headroom into a single horizontal scan.

- **Imagery stance:** Restraint over decoration. On workspace screens, data and crisp iconography (Lucide, uniform stroke weight) carry the UI — no decorative illustrations, stock finance imagery, or ornamental icon tiles. On the public `/` entry surface, lead with real product truth and crisp interface demonstrations rather than generic lifestyle photos.
- **Motion grammar:** Fast, state-driven, and strictly functional (target 150–250ms transitions for state changes, focus feedback, sheet/dialog open-close, and optimistic row updates). No orchestrated page-load choreography, parallax, or decorative hover bounce; respect `prefers-reduced-motion`.

**Key Characteristics:**
- Light-first optical-white canvas with high-contrast banknote-ink text (WCAG AA minimum, aiming higher on primary figures).
- Zero nested-card clutter; 1px structural hairlines and whitespace replace stacked boxes.
- Single committed deep-jade/teal shell and primary-action accent, paired with unambiguous semantic threshold states.
- Strict vertical alignment of all PHP (`₱`) amounts via `font-variant-numeric: tabular-nums`.
- Inline Budget Runway Bars with a visible 80% warning tick mark and non-color state cues.

## Colors

Restrained neutral architecture anchored by a single committed deep-jade/teal shell accent, reserving saturated semantic hues exclusively for financial meaning and budget thresholds. Exact hex/OKLCH values are `[to be resolved during implementation]`.

### Primary
- **Mint Ink / Deep Jade** (`[to be resolved during implementation]`): Committed primary accent for shell anchoring (navigation rail/header markers), primary actions (e.g., Quick Add), active navigation states, and focus rings.

### Neutral
- **Optical Paper** (`[to be resolved during implementation]`): Primary content canvas for maximum daylight legibility on mobile and crisp whitespace on laptop.
- **Tinted Shell Ground** (`[to be resolved during implementation]`): Subtle cool-neutral secondary surface differentiating navigation chrome, table headers, or summary strips from the main canvas without heavy boxes.
- **Banknote Ink** (`[to be resolved during implementation]`): High-contrast primary ink for headings, wallet names, and all primary PHP amounts.
- **Graphite Secondary** (`[to be resolved during implementation]`): Muted yet WCAG AA-compliant ink for timestamps, wallet type metadata, transfer notes, and secondary labels.
- **Hairline Rule** (`[to be resolved during implementation]`): Subtle 1px structural dividers separating ledger rows, wallet items, and section bands.

### Semantic & Budget Thresholds
- **Threshold Normal (`<80%`) & Inflow** (`[to be resolved during implementation]`): Calm deep-jade/emerald cue signaling healthy budget headroom or positive income inflow.
- **Threshold Warning (`80–99%`)** (`[to be resolved during implementation]`): High-contrast ochre/amber cue signaling approaching monthly category limits, paired with explicit warning text/iconography.
- **Threshold Exceeded (`>=100%`) & Destructive** (`[to be resolved during implementation]`): Crisp vermilion/crimson cue signaling exceeded category budgets, destructive actions, and validation errors, paired with explicit exceeded text/iconography.
- **Transfer Neutral** (`[to be resolved during implementation]`): Distinct non-spending indicator for atomic wallet-to-wallet transfers so transfers never read as expenses or income.

### Named Rules
- **The Earned Color Rule.** Never use color for decoration or inactive chrome; every chromatic pixel must signal primary action, active selection, wallet/category differentiation, or a financial state.
- **The Threshold Legibility Rule.** Budget states (`<80%` normal, `80–99%` warning, `>=100%` exceeded) must never rely on color alone — always pair color with numeric percentage, status label/badge or icon, and the 80% track tick.

## Typography

**UI & Numeric Font:** Single workhorse neo-grotesque sans-serif (`[to be resolved during implementation]`, avoiding decorative display fonts in Operate UI). **Monospace (optional):** Only if needed for raw identifiers or CSV previews (`[to be resolved during implementation]`); primary currency figures stay in the UI sans with strict tabular numerals so they feel cohesive rather than code-like.

### Hierarchy
Fixed `rem`-based scale (not fluid `clamp()` sizing) with a tight Operate-mode ratio (~1.125–1.2) so dense financial views stay scannable without noisy jumps. Exact sizes, weights, and line-heights are `[to be resolved during implementation]`:
- **Hero Balance / Net Worth** (`[to be resolved during implementation]`): Largest numeric anchor on the dashboard; crisp weight contrast with `tabular-nums`.
- **Section Heading** (`[to be resolved during implementation]`): Clear structural landmarks for Wallets, Monthly Budgets, and Ledger bands.
- **Wallet & Row Primary** (`[to be resolved during implementation]`): Wallet names, category names, and primary ledger amounts (`tabular-nums`, right-aligned in tables).
- **Body & Notes** (`[to be resolved during implementation]`): Transaction notes, form inputs, and helper copy (prose capped around 65–75ch where applicable).
- **Micro Label & Status** (`[to be resolved during implementation]`): Wallet type tags (`Cash`, `Bank`, `E-Wallet`, `Credit Card`), date metadata, and budget threshold badges.

### Named Rules
- **The Vertical Centavo Rule.** Every PHP (`₱`) amount, percentage, and numeric summary across wallets, ledger rows, charts, and budgets MUST apply `font-variant-numeric: tabular-nums` and right-align in columnar views so decimals align vertically.

## Layout

Directional invariants for both laptop and mobile viewports (exact container widths, breakpoints, and spacing tokens `[to be resolved during implementation]`):

- **Structural responsive adaptation:** Use breakpoint-driven structural shifts (persistent sidebar/rail on laptop collapsing to compact mobile navigation + reachable primary quick-add trigger on mobile; tabular ledger rows on laptop collapsing cleanly to scannable two-line rows on mobile) rather than shrinking fonts fluidly.
- **Flat banded rhythm:** Organize pages into crisp horizontal bands and aligned grids separated by generous whitespace and 1px hairline rules — never cards inside cards.
- **Predictable scan order:** Keep wallet balances, monthly budget guardrails, and recent ledger rows visually distinct through whitespace, alignment, and typographic weight so users can check net position and category headroom in seconds.
- **Keyboard-first ergonomics:** Maintain logical tab order, visible focus rings, and mouse-free quick transaction entry across all primary workflows.

## Elevation & Depth

Directional invariants (exact overlay shadow values `[to be resolved during implementation]`):

- **Flat by default:** Main workspace content sits flat on the optical-white canvas with tonal surface separation (shell vs. content) and 1px hairline borders — no ambient drop shadows on wallet rows, budget bars, or ledger tables.
- **Functional overlay elevation only:** Reserve subtle elevation and crisp borders strictly for transient layers that sit above the workspace — Quick-Add transaction/transfer dialogs, dropdown menus, date/month pickers, and toast notifications — rendered via portals/`<dialog>`/popover mechanisms so they escape clipping containers cleanly.

## Shapes

Directional invariants (exact radius and stroke tokens `[to be resolved during implementation]`):

- **Crisp, restrained geometry:** Small, consistent corner radii across buttons, inputs, status badges, and transient dialogs — sharp enough to feel precise and financial, never pill-heavy or toy-like.
- **Hairline discipline:** 1px crisp borders for structural separation, form controls, and active focus states.
- **Inline Budget Runway Bar:** A razor-thin horizontal progress track with a subtle vertical tick marking the category's alert threshold (default 80%) and clear visual overflow indication when spending hits `>=100%`.

## Do's and Don'ts

### Do:
- **Do** format every currency value from integer minor units (`BIGINT`) using `Intl.NumberFormat` (`PHP` / `₱`) with `font-variant-numeric: tabular-nums` and vertically aligned decimals.
- **Do** use **"Wallets"** as the user-facing term across all navigation, labels, and copy (mapping cleanly to `Cash`, `Bank`, `E-Wallet`, and `Credit Card`).
- **Do** pair color with text/percentage/icon cues and the 80% runway tick on all monthly budget thresholds (`<80%` normal, `80–99%` warning, `>=100%` exceeded).
- **Do** separate workspace sections with crisp whitespace and 1px hairline rules rather than wrapping sections in nested cards.
- **Do** ship complete interactive states (`default`, `hover`, `focus-visible`, `active`, `disabled`, `loading` skeleton, `error`, and instructive `empty` states) with WCAG AA contrast and full keyboard operability.
- **Do** visually distinguish atomic wallet-to-wallet transfers from expenses and income so users immediately see they do not inflate spending or budgets.

### Don't:
- **Don't** nest cards inside cards, stack drop shadows on data panels, or add decorative gradients/glassmorphism.
- **Don't** introduce decorative display fonts into Operate UI labels, buttons, tables, or numeric readouts.
- **Don't** rely on color alone to communicate budget warnings, exceeded states, or income vs. expense direction.
- **Don't** add orchestrated page-load animations or gratuitous motion that slows down daily transaction logging.
- **Don't** invent placeholder commercial claims, testimonials, or unverified metrics on the public `/` surface.
- **Don't** build dark mode tokens prematurely unless explicitly prioritized — keep light-first contrast spotless first.
