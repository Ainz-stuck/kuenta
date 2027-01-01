import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockCreateClient = vi.fn();

vi.mock('@/src/lib/supabase/server', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

import { GET } from '@/src/app/api/transactions/export/route';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const WALLET_CASH = '11111111-1111-4111-8111-111111111111';
const WALLET_GCASH = '22222222-2222-4222-8222-222222222222';
const CAT_FOOD = '33333333-3333-4333-8333-333333333333';
const GROUP_1 = '55555555-5555-4555-8555-555555555555';

interface ExportTx {
  id: string;
  account_id: string;
  category_id: string | null;
  type: 'expense' | 'income' | 'transfer';
  amount_minor: number;
  occurred_at: string;
  created_at: string;
  transfer_group_id: string | null;
  note: string | null;
}

function makeTx(index: number, overrides: Partial<ExportTx> = {}): ExportTx {
  const padded = String(index).padStart(12, '0');
  return {
    id: `aaaaaaaa-aaaa-4aaa-8aaa-${padded}`,
    account_id: WALLET_CASH,
    category_id: CAT_FOOD,
    type: 'expense',
    amount_minor: 1000 + index,
    occurred_at: '2026-04-15T04:30:00.000Z',
    created_at: '2026-04-15T04:30:00.000Z',
    transfer_group_id: null,
    note: `Row ${index}`,
    ...overrides,
  };
}

function createExportSupabase(opts: {
  user?: { id: string } | null;
  profile?: { currency_code: string; timezone: string } | null;
  accounts?: Array<{ id: string; name: string }>;
  categories?: Array<{ id: string; name: string }>;
  txBatchHandler?: (callIndex: number, ops: Array<[string, ...unknown[]]>) => {
    data: ExportTx[] | null;
    error: { message: string } | null;
  };
  counterpartLegs?: Array<{
    id: string;
    account_id: string;
    transfer_group_id: string | null;
  }>;
  counterpartLegsHandler?: (chunk: string[]) => Array<{
    id: string;
    account_id: string;
    transfer_group_id: string | null;
  }>;
}) {
  let mainTxCall = 0;
  const txOpsHistory: Array<Array<[string, ...unknown[]]>> = [];
  const counterpartInChunks: string[][] = [];

  const client = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: opts.user === undefined ? { id: USER_ID } : opts.user },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      const ops: Array<[string, ...unknown[]]> = [];

      const builder: Record<string, unknown> = {};
      for (const method of [
        'select',
        'eq',
        'gte',
        'lt',
        'is',
        'not',
        'ilike',
        'or',
        'order',
        'in',
      ]) {
        builder[method] = (...args: unknown[]) => {
          ops.push([method, ...args]);
          return builder;
        };
      }

      builder.maybeSingle = async () => {
        if (table === 'profiles') {
          return {
            data:
              opts.profile === undefined
                ? { currency_code: 'PHP', timezone: 'Asia/Manila' }
                : opts.profile,
            error: null,
          };
        }
        return { data: null, error: null };
      };

      builder.limit = async (n: number) => {
        ops.push(['limit', n]);
        if (table === 'transactions') {
          txOpsHistory.push(ops);
          const idx = mainTxCall++;
          return (
            opts.txBatchHandler?.(idx, ops) ?? {
              data: [],
              error: null,
            }
          );
        }
        return { data: [], error: null };
      };

      builder.then = (
        resolve: (value: { data: unknown; error: null }) => unknown,
        reject?: (reason: unknown) => unknown
      ) => {
        if (table === 'accounts') {
          return Promise.resolve({
            data: opts.accounts ?? [
              { id: WALLET_CASH, name: 'Cash' },
              { id: WALLET_GCASH, name: 'GCash' },
            ],
            error: null,
          }).then(resolve, reject);
        }
        if (table === 'categories') {
          return Promise.resolve({
            data: opts.categories ?? [{ id: CAT_FOOD, name: 'Food & Dining' }],
            error: null,
          }).then(resolve, reject);
        }
        if (table === 'transactions') {
          // Counterpart legs batch query uses `.in('transfer_group_id', chunk)` without `.limit()`
          const inOp = ops.find(([op]) => op === 'in');
          const chunk = Array.isArray(inOp?.[2]) ? (inOp[2] as string[]) : [];
          counterpartInChunks.push(chunk);
          const data = opts.counterpartLegsHandler
            ? opts.counterpartLegsHandler(chunk)
            : (opts.counterpartLegs ?? []);
          return Promise.resolve({
            data,
            error: null,
          }).then(resolve, reject);
        }
        return Promise.resolve({ data: [], error: null }).then(resolve, reject);
      };

      return builder;
    }),
  };

  return { client, txOpsHistory, counterpartInChunks };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/transactions/export', () => {
  it('returns 401 when unauthenticated', async () => {
    const { client } = createExportSupabase({ user: null });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await GET(
      new NextRequest('http://localhost:3000/api/transactions/export')
    );

    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
  });

  it('returns 400 for invalid month, accountId, categoryId, or type parameters', async () => {
    const invalidUrls = [
      'http://localhost:3000/api/transactions/export?month=2026-13',
      'http://localhost:3000/api/transactions/export?accountId=not-a-uuid',
      'http://localhost:3000/api/transactions/export?categoryId=bad',
      'http://localhost:3000/api/transactions/export?type=bogus',
    ];

    for (const url of invalidUrls) {
      const { client } = createExportSupabase({});
      mockCreateClient.mockResolvedValueOnce(client);

      const res = await GET(new NextRequest(url));
      expect(res.status).toBe(400);
    }
  });

  it('paginates across >1000 rows using keyset cursor .or() clauses', async () => {
    const batch1 = Array.from({ length: 1000 }, (_, i) => makeTx(i + 1));
    const batch2 = Array.from({ length: 250 }, (_, i) => makeTx(1001 + i));

    const { client, txOpsHistory } = createExportSupabase({
      txBatchHandler: (callIndex) => {
        if (callIndex === 0) return { data: batch1, error: null };
        if (callIndex === 1) return { data: batch2, error: null };
        return { data: [], error: null };
      },
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await GET(
      new NextRequest('http://localhost:3000/api/transactions/export?month=2026-04')
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain(
      'kuenta-transactions-2026-04.csv'
    );

    const body = await res.text();
    const lines = body.trim().split('\r\n');
    expect(lines.length).toBe(1 + 1250);

    // First batch has no cursor .or(); second batch uses keyset cursor .or()
    expect(txOpsHistory.length).toBe(2);
    expect(txOpsHistory[0].some(([op]) => op === 'or')).toBe(false);
    expect(txOpsHistory[1].some(([op]) => op === 'or')).toBe(true);
  });

  it('returns 413 when export exceeds 50,000 rows (50,000 + 1 overflow check)', async () => {
    const fullBatch = Array.from({ length: 1000 }, (_, i) => makeTx(i + 1));
    const overflowRow = [makeTx(50001)];

    const { client, txOpsHistory } = createExportSupabase({
      txBatchHandler: (callIndex) => {
        if (callIndex < 50) return { data: fullBatch, error: null };
        return { data: overflowRow, error: null };
      },
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await GET(
      new NextRequest('http://localhost:3000/api/transactions/export')
    );

    expect(res.status).toBe(413);
    const json = (await res.json()) as { error: string };
    expect(json.error).toContain('50,000');
    // 50 full batches of 1000 + 1 overflow probe with limit(1)
    expect(txOpsHistory.length).toBe(51);
    expect(txOpsHistory[50]).toContainEqual(['limit', 1]);
  });

  it('resolves Counterpart Wallet for paired transfers, falls back invalid currency to PHP, and neutralizes formula injection', async () => {
    const transferOut = makeTx(1, {
      id: '10000000-0000-4000-8000-000000000001',
      account_id: WALLET_CASH,
      category_id: null,
      type: 'expense',
      amount_minor: 50000,
      transfer_group_id: GROUP_1,
      note: '=SUM(A1:A5)',
    });
    const regularExpense = makeTx(2, {
      id: '10000000-0000-4000-8000-000000000002',
      account_id: WALLET_GCASH,
      category_id: CAT_FOOD,
      type: 'expense',
      amount_minor: 12550,
      transfer_group_id: null,
      note: '+cmd|calc',
    });

    const { client } = createExportSupabase({
      profile: { currency_code: 'BAD', timezone: 'Asia/Manila' },
      txBatchHandler: (callIndex) =>
        callIndex === 0
          ? { data: [transferOut, regularExpense], error: null }
          : { data: [], error: null },
      counterpartLegs: [
        {
          id: '10000000-0000-4000-8000-000000000001',
          account_id: WALLET_CASH,
          transfer_group_id: GROUP_1,
        },
        {
          id: '10000000-0000-4000-8000-000000000099',
          account_id: WALLET_GCASH,
          transfer_group_id: GROUP_1,
        },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await GET(
      new NextRequest('http://localhost:3000/api/transactions/export')
    );

    expect(res.status).toBe(200);
    const lines = (await res.text()).trim().split('\r\n');
    expect(lines.length).toBe(3);

    // Header includes Counterpart Wallet
    expect(lines[0]).toContain('Counterpart Wallet');
    const headers = lines[0].split(',');
    const counterpartIdx = headers.indexOf('Counterpart Wallet');
    expect(counterpartIdx).toBeGreaterThan(-1);

    // Transfer row has GCash as Counterpart Wallet, PHP fallback, Excluded budget impact, neutralized note
    const transferCells = lines[1].split(',');
    expect(transferCells[counterpartIdx]).toBe('GCash');
    expect(lines[1]).toContain(',transfer,outflow,Cash,');
    expect(lines[1]).toContain(',PHP,Excluded,');
    expect(lines[1]).toContain("'=SUM(A1:A5)");

    // Regular expense row has empty Counterpart Wallet and neutralized formula note
    const expenseCells = lines[2].split(',');
    expect(expenseCells[counterpartIdx]).toBe('');
    expect(lines[2]).toContain("'+cmd|calc");
  });

  it('makes zero extra transfer_group_id queries when both transfer legs are already in exportedRows', async () => {
    const legOut = makeTx(1, {
      id: '10000000-0000-4000-8000-000000000001',
      account_id: WALLET_CASH,
      category_id: null,
      type: 'expense',
      amount_minor: 50000,
      transfer_group_id: GROUP_1,
      note: 'Cash to GCash',
    });
    const legIn = makeTx(2, {
      id: '10000000-0000-4000-8000-000000000002',
      account_id: WALLET_GCASH,
      category_id: null,
      type: 'income',
      amount_minor: 50000,
      transfer_group_id: GROUP_1,
      note: 'Cash to GCash',
    });

    const { client, counterpartInChunks } = createExportSupabase({
      txBatchHandler: (callIndex) =>
        callIndex === 0
          ? { data: [legOut, legIn], error: null }
          : { data: [], error: null },
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await GET(
      new NextRequest('http://localhost:3000/api/transactions/export')
    );

    expect(res.status).toBe(200);
    expect(counterpartInChunks).toEqual([]);

    const lines = (await res.text()).trim().split('\r\n');
    const headers = lines[0].split(',');
    const counterpartIdx = headers.indexOf('Counterpart Wallet');
    expect(lines[1].split(',')[counterpartIdx]).toBe('GCash');
    expect(lines[2].split(',')[counterpartIdx]).toBe('Cash');
  });

  it('chunks missing transfer_group_id lookups into batches of at most 100 IDs for filtered exports', async () => {
    const missingCount = 125;
    const singleLegRows = Array.from({ length: missingCount }, (_, i) => {
      const suffix = String(i + 1).padStart(12, '0');
      return makeTx(i + 1, {
        id: `11111111-0000-4000-8000-${suffix}`,
        account_id: WALLET_CASH,
        category_id: null,
        type: 'expense',
        transfer_group_id: `22222222-0000-4000-8000-${suffix}`,
      });
    });

    const { client, counterpartInChunks } = createExportSupabase({
      txBatchHandler: (callIndex) =>
        callIndex === 0
          ? { data: singleLegRows, error: null }
          : { data: [], error: null },
      counterpartLegsHandler: (chunk) =>
        chunk.map((groupId) => ({
          id: `99999999-${groupId.slice(9)}`,
          account_id: WALLET_GCASH,
          transfer_group_id: groupId,
        })),
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await GET(
      new NextRequest(
        `http://localhost:3000/api/transactions/export?accountId=${WALLET_CASH}`
      )
    );

    expect(res.status).toBe(200);
    expect(counterpartInChunks.map((c) => c.length)).toEqual([100, 25]);

    const lines = (await res.text()).trim().split('\r\n');
    expect(lines.length).toBe(1 + missingCount);
    const headers = lines[0].split(',');
    const counterpartIdx = headers.indexOf('Counterpart Wallet');
    expect(lines[1].split(',')[counterpartIdx]).toBe('GCash');
    expect(lines[125].split(',')[counterpartIdx]).toBe('GCash');
  });

  it('supports ?year=YYYY filtering with timezone bounds, filename suffix, and 400 on invalid year', async () => {
    const invalidMock = createExportSupabase({});
    mockCreateClient.mockResolvedValueOnce(invalidMock.client);

    const badRes = await GET(
      new NextRequest('http://localhost:3000/api/transactions/export?year=25')
    );
    expect(badRes.status).toBe(400);

    const { client, txOpsHistory } = createExportSupabase({
      profile: { currency_code: 'PHP', timezone: 'Asia/Manila' },
      txBatchHandler: (callIndex) =>
        callIndex === 0
          ? { data: [makeTx(1, { occurred_at: '2025-06-15T04:00:00.000Z' })], error: null }
          : { data: [], error: null },
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await GET(
      new NextRequest('http://localhost:3000/api/transactions/export?year=2025')
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain(
      'kuenta-transactions-2025.csv'
    );
    expect(txOpsHistory[0]).toContainEqual([
      'gte',
      'occurred_at',
      '2024-12-31T16:00:00.000Z',
    ]);
    expect(txOpsHistory[0]).toContainEqual([
      'lt',
      'occurred_at',
      '2025-12-31T16:00:00.000Z',
    ]);
  });
});
