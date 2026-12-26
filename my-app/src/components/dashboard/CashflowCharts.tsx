'use client';

import { useState } from 'react';
import { formatMoney } from '@/src/lib/money';

export interface CategorySpendPoint {
  categoryId: string | null;
  categoryName: string;
  color: string;
  amountMinor: number;
}

export interface MonthlyCashflowPoint {
  month: string;
  label: string;
  incomeMinor: number;
  expenseMinor: number;
}

export interface CashflowChartsProps {
  selectedMonth: string;
  selectedMonthLabel: string;
  categoryBreakdown: CategorySpendPoint[];
  monthlySeries: MonthlyCashflowPoint[];
  currencyCode?: string;
}

const FALLBACK_COLORS = [
  '#065f46',
  '#0f766e',
  '#334155',
  '#b45309',
  '#be123c',
  '#1d4ed8',
  '#52525b',
];

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function resolveSegmentColor(rawColor: string, index: number): string {
  const trimmed = rawColor.trim();
  if (
    HEX_COLOR_RE.test(trimmed) &&
    trimmed.toLowerCase() !== '#ffffff' &&
    trimmed.toLowerCase() !== '#fff'
  ) {
    return trimmed;
  }
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

function niceScaleMax(maxMinor: number): number {
  if (maxMinor <= 0) return 100000; // ₱1,000.00 default scale
  const pesos = maxMinor / 100;
  const magnitude = Math.pow(10, Math.floor(Math.log10(pesos)));
  const normalized = pesos / magnitude;
  let nice = 10;
  if (normalized <= 1) nice = 1;
  else if (normalized <= 2) nice = 2;
  else if (normalized <= 2.5) nice = 2.5;
  else if (normalized <= 5) nice = 5;
  return Math.round(nice * magnitude * 100);
}

export function CashflowCharts({
  selectedMonth,
  selectedMonthLabel,
  categoryBreakdown,
  monthlySeries,
  currencyCode = 'PHP',
}: CashflowChartsProps) {
  const [activeCategoryKey, setActiveCategoryKey] = useState<string | null>(
    null
  );
  const [focusedMonth, setFocusedMonth] = useState<string>(selectedMonth);

  // Prepare category donut data (expense rows only, positive amounts)
  const positiveCategories = categoryBreakdown
    .filter((item) => item.amountMinor > 0)
    .sort((a, b) => b.amountMinor - a.amountMinor);

  const consolidatedCategories: (CategorySpendPoint & { key: string })[] = [];
  if (positiveCategories.length <= 6) {
    positiveCategories.forEach((item, index) => {
      consolidatedCategories.push({
        ...item,
        key: item.categoryId ?? `uncategorized-${index}`,
        color: resolveSegmentColor(item.color, index),
      });
    });
  } else {
    const topFive = positiveCategories.slice(0, 5);
    const tail = positiveCategories.slice(5);
    topFive.forEach((item, index) => {
      consolidatedCategories.push({
        ...item,
        key: item.categoryId ?? `uncategorized-${index}`,
        color: resolveSegmentColor(item.color, index),
      });
    });
    const otherMinor = tail.reduce((sum, item) => sum + item.amountMinor, 0);
    consolidatedCategories.push({
      categoryId: '__other__',
      categoryName: `Other (${tail.length})`,
      color: '#71717a',
      amountMinor: otherMinor,
      key: '__other__',
    });
  }

  const totalCategoryExpenseMinor = consolidatedCategories.reduce(
    (sum, item) => sum + item.amountMinor,
    0
  );

  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  const donutSegments = consolidatedCategories.reduce<
    Array<{
      key: string;
      categoryName: string;
      color: string;
      amountMinor: number;
      percent: number;
      dashLength: number;
      dashOffset: number;
    }>
  >((acc, item) => {
    const previousLength = acc.reduce((sum, seg) => sum + seg.dashLength, 0);
    const ratio =
      totalCategoryExpenseMinor > 0
        ? item.amountMinor / totalCategoryExpenseMinor
        : 0;
    const dashLength = ratio * circumference;
    acc.push({
      key: item.key,
      categoryName: item.categoryName,
      color: item.color,
      amountMinor: item.amountMinor,
      percent: Math.round(ratio * 1000) / 10,
      dashLength,
      dashOffset: -previousLength,
    });
    return acc;
  }, []);

  const activeCategory =
    donutSegments.find((seg) => seg.key === activeCategoryKey) ?? null;

  // Prepare 6-month grouped bar chart data
  const hasAnyMonthlyData = monthlySeries.some(
    (point) => point.incomeMinor > 0 || point.expenseMinor > 0
  );
  const rawMaxMinor = monthlySeries.reduce(
    (max, point) => Math.max(max, point.incomeMinor, point.expenseMinor),
    0
  );
  const scaleMaxMinor = niceScaleMax(rawMaxMinor);
  const yTicks = [scaleMaxMinor, Math.round(scaleMaxMinor / 2), 0];

  const activeMonthPoint =
    monthlySeries.find((m) => m.month === focusedMonth) ??
    monthlySeries.find((m) => m.month === selectedMonth) ??
    monthlySeries[monthlySeries.length - 1] ??
    null;

  const activeMonthNet = activeMonthPoint
    ? activeMonthPoint.incomeMinor - activeMonthPoint.expenseMinor
    : 0;

  // SVG bar geometry
  const svgWidth = 540;
  const svgHeight = 204;
  const padLeft = 96;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 28;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;
  const groupCount = Math.max(monthlySeries.length, 1);
  const groupWidth = plotWidth / groupCount;
  const barWidth = Math.min(20, Math.max(10, Math.floor((groupWidth - 18) / 2)));
  const barGap = 4;

  return (
    <section
      aria-labelledby="cashflow-heading"
      className="grid grid-cols-1 gap-10 lg:grid-cols-12"
    >
      {/* Category spending breakdown donut */}
      <div className="lg:col-span-5">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2
            id="cashflow-heading"
            className="text-base font-semibold tracking-tight text-zinc-950"
          >
            Spending by category
          </h2>
          <span className="text-xs text-zinc-600">
            {selectedMonthLabel} · Transfers excluded
          </span>
        </div>

        {donutSegments.length === 0 ? (
          <div className="border-y border-zinc-200 px-4 py-10 text-center">
            <p className="text-sm font-medium text-zinc-900">
              No expenses for {selectedMonthLabel}
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-zinc-600">
              Log an expense with Quick Add to see how spending splits across
              categories. Wallet-to-wallet transfers are excluded.
            </p>
          </div>
        ) : (
          <div className="border-y border-zinc-200 py-5">
            <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
              <div className="relative h-44 w-44 shrink-0">
                <svg
                  viewBox="0 0 180 180"
                  className="h-full w-full"
                  role="img"
                  aria-label={`Category spending breakdown for ${selectedMonthLabel}. Total spent ${formatMoney(totalCategoryExpenseMinor, currencyCode)}. ${donutSegments
                    .map(
                      (seg) =>
                        `${seg.categoryName}: ${formatMoney(seg.amountMinor, currencyCode)} (${seg.percent}%)`
                    )
                    .join(', ')}.`}
                >
                  <circle
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke="#f4f4f5"
                    strokeWidth="18"
                  />
                  <g transform="rotate(-90 90 90)">
                    {donutSegments.map((seg) => {
                      const isDimmed =
                        activeCategoryKey !== null &&
                        activeCategoryKey !== seg.key;
                      return (
                        <circle
                          key={seg.key}
                          cx="90"
                          cy="90"
                          r={radius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="18"
                          strokeDasharray={`${Math.max(seg.dashLength - 1, 0)} ${circumference}`}
                          strokeDashoffset={seg.dashOffset}
                          className={`cursor-pointer transition-opacity duration-150 motion-reduce:transition-none ${
                            isDimmed ? 'opacity-30' : 'opacity-100'
                          }`}
                          onMouseEnter={() => setActiveCategoryKey(seg.key)}
                          onMouseLeave={() => setActiveCategoryKey(null)}
                        />
                      );
                    })}
                  </g>
                </svg>

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
                  <span className="max-w-full truncate text-[11px] font-medium text-zinc-600">
                    {activeCategory ? activeCategory.categoryName : 'Total spent'}
                  </span>
                  <span className="mt-0.5 max-w-full truncate text-xs font-semibold tabular-nums text-zinc-950">
                    {formatMoney(
                      activeCategory
                        ? activeCategory.amountMinor
                        : totalCategoryExpenseMinor,
                      currencyCode
                    )}
                  </span>
                  {activeCategory && (
                    <span className="mt-0.5 text-[11px] tabular-nums text-zinc-600">
                      {activeCategory.percent.toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>

              <ul className="w-full min-w-0 flex-1 divide-y divide-zinc-200 border-t border-zinc-200 sm:border-t-0">
                {donutSegments.map((seg) => {
                  const isActive = activeCategoryKey === seg.key;
                  return (
                    <li key={seg.key}>
                      <button
                        type="button"
                        onMouseEnter={() => setActiveCategoryKey(seg.key)}
                        onMouseLeave={() => setActiveCategoryKey(null)}
                        onFocus={() => setActiveCategoryKey(seg.key)}
                        onBlur={() => setActiveCategoryKey(null)}
                        className={`flex w-full items-center justify-between gap-2 py-2 text-left text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 ${
                          isActive ? 'bg-zinc-50' : 'hover:bg-zinc-50/70'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-xs"
                            style={{ backgroundColor: seg.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium text-zinc-900">
                            {seg.categoryName}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-baseline gap-3">
                          <span className="w-11 text-right tabular-nums text-zinc-600">
                            {seg.percent.toFixed(1)}%
                          </span>
                          <span className="min-w-20 text-right font-semibold tabular-nums text-zinc-950">
                            {formatMoney(seg.amountMinor, currencyCode)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* Monthly Income vs Expense Grouped Bar Chart */}
      <div className="lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold tracking-tight text-zinc-950">
            Income vs. expense (6 months)
          </h2>

          <div className="flex items-center gap-4 text-xs text-zinc-700">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs bg-emerald-800"
                aria-hidden="true"
              />
              Income
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs bg-zinc-700"
                aria-hidden="true"
              />
              Expense
            </span>
          </div>
        </div>

        {!hasAnyMonthlyData ? (
          <div className="border-y border-zinc-200 px-4 py-10 text-center">
            <p className="text-sm font-medium text-zinc-900">
              No cashflow history yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-zinc-600">
              Record income or expenses to compare monthly inflows against
              spending over the 6-month window. Transfers are excluded.
            </p>
          </div>
        ) : (
          <div className="border-y border-zinc-200 py-4">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="h-auto w-full overflow-visible"
              role="img"
              aria-label={`Monthly income versus expense for the 6 months ending ${selectedMonthLabel}. ${monthlySeries
                .map(
                  (m) =>
                    `${m.label}: income ${formatMoney(m.incomeMinor, currencyCode)}, expense ${formatMoney(m.expenseMinor, currencyCode)}`
                )
                .join('; ')}.`}
            >
              {/* Horizontal hairline gridlines & formatted Y ticks */}
              {yTicks.map((tickMinor) => {
                const ratio =
                  scaleMaxMinor > 0 ? tickMinor / scaleMaxMinor : 0;
                const y = padTop + plotHeight - ratio * plotHeight;
                return (
                  <g key={tickMinor}>
                    <line
                      x1={padLeft}
                      x2={svgWidth - padRight}
                      y1={y}
                      y2={y}
                      stroke={tickMinor === 0 ? '#d4d4d8' : '#e4e4e7'}
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-zinc-600 text-[10px]"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {formatMoney(tickMinor, currencyCode)}
                    </text>
                  </g>
                );
              })}

              {/* Grouped month bars */}
              {monthlySeries.map((point, index) => {
                const groupX = padLeft + index * groupWidth;
                const centerX = groupX + groupWidth / 2;
                const incomeHeight =
                  scaleMaxMinor > 0
                    ? (point.incomeMinor / scaleMaxMinor) * plotHeight
                    : 0;
                const expenseHeight =
                  scaleMaxMinor > 0
                    ? (point.expenseMinor / scaleMaxMinor) * plotHeight
                    : 0;
                const incomeX = centerX - barGap / 2 - barWidth;
                const expenseX = centerX + barGap / 2;
                const isSelected = point.month === selectedMonth;
                const isFocused = point.month === activeMonthPoint?.month;

                return (
                  <g
                    key={point.month}
                    className="cursor-pointer"
                    onMouseEnter={() => setFocusedMonth(point.month)}
                    onClick={() => setFocusedMonth(point.month)}
                  >
                    <rect
                      x={groupX + 3}
                      y={padTop}
                      width={Math.max(groupWidth - 6, 0)}
                      height={plotHeight}
                      fill={isFocused ? '#f4f4f5' : 'transparent'}
                      rx="2"
                    />

                    {point.incomeMinor > 0 && (
                      <rect
                        x={incomeX}
                        y={padTop + plotHeight - Math.max(incomeHeight, 2)}
                        width={barWidth}
                        height={Math.max(incomeHeight, 2)}
                        fill="#065f46"
                        rx="1.5"
                      >
                        <title>
                          {point.label} Income:{' '}
                          {formatMoney(point.incomeMinor, currencyCode)}
                        </title>
                      </rect>
                    )}

                    {point.expenseMinor > 0 && (
                      <rect
                        x={expenseX}
                        y={padTop + plotHeight - Math.max(expenseHeight, 2)}
                        width={barWidth}
                        height={Math.max(expenseHeight, 2)}
                        fill="#3f3f46"
                        rx="1.5"
                      >
                        <title>
                          {point.label} Expense:{' '}
                          {formatMoney(point.expenseMinor, currencyCode)}
                        </title>
                      </rect>
                    )}

                    <text
                      x={centerX}
                      y={svgHeight - 8}
                      textAnchor="middle"
                      className={`text-[11px] ${
                        isSelected
                          ? 'fill-emerald-900 font-semibold'
                          : 'fill-zinc-600'
                      }`}
                    >
                      {point.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Keyboard-accessible month selector & tabular readout strip */}
            {activeMonthPoint && (
              <div className="mt-3 border-t border-zinc-200 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div
                    className="flex flex-wrap items-center gap-1"
                    role="group"
                    aria-label="Inspect monthly totals"
                  >
                    {monthlySeries.map((point) => {
                      const isActive = point.month === activeMonthPoint.month;
                      return (
                        <button
                          key={point.month}
                          type="button"
                          onClick={() => setFocusedMonth(point.month)}
                          onFocus={() => setFocusedMonth(point.month)}
                          aria-pressed={isActive}
                          className={`rounded-sm px-2 py-0.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 ${
                            isActive
                              ? 'bg-emerald-900 text-white'
                              : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950'
                          }`}
                        >
                          {point.label}
                        </button>
                      );
                    })}
                  </div>

                  <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums">
                    <div className="flex items-baseline gap-1.5">
                      <dt className="text-zinc-600">Income</dt>
                      <dd className="font-semibold text-emerald-900">
                        {formatMoney(activeMonthPoint.incomeMinor, currencyCode)}
                      </dd>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <dt className="text-zinc-600">Expense</dt>
                      <dd className="font-semibold text-zinc-950">
                        {formatMoney(
                          activeMonthPoint.expenseMinor,
                          currencyCode
                        )}
                      </dd>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <dt className="text-zinc-600">Net</dt>
                      <dd
                        className={`font-semibold ${
                          activeMonthNet < 0
                            ? 'text-rose-700'
                            : 'text-emerald-900'
                        }`}
                      >
                        {activeMonthNet > 0 ? '+' : ''}
                        {formatMoney(activeMonthNet, currencyCode)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
