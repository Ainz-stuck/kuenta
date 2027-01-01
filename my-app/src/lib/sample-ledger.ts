import type { AccountType } from '@/src/types/database.types';

export const PREVIEW_CURRENCY = 'PHP';
export const SAMPLE_TRANSFER_MINOR = 500000;

export interface SampleWallet {
  id: 'cash' | 'bpi' | 'gcash' | 'card';
  name: string;
  type: AccountType;
  balanceMinor: number;
}

export interface SampleBudget {
  id: 'groceries' | 'dining' | 'transport';
  category: string;
  spentMinor: number;
  limitMinor: number;
  thresholdPct: number;
}

export const SAMPLE_WALLETS: ReadonlyArray<SampleWallet> = [
  { id: 'cash', name: 'Cash', type: 'cash', balanceMinor: 485050 },
  { id: 'bpi', name: 'BPI Savings', type: 'bank', balanceMinor: 6420000 },
  { id: 'gcash', name: 'GCash', type: 'e_wallet', balanceMinor: 1245075 },
  { id: 'card', name: 'Credit Card', type: 'credit_card', balanceMinor: -832025 },
];

export const SAMPLE_NET_WORTH_MINOR: bigint = SAMPLE_WALLETS.reduce(
  (sum, wallet) => sum + BigInt(wallet.balanceMinor),
  BigInt(0)
);

export const SAMPLE_BUDGETS: ReadonlyArray<SampleBudget> = [
  {
    id: 'groceries',
    category: 'Groceries',
    spentMinor: 560000,
    limitMinor: 1000000,
    thresholdPct: 80,
  },
  {
    id: 'dining',
    category: 'Dining Out',
    spentMinor: 380000,
    limitMinor: 500000,
    thresholdPct: 80,
  },
  {
    id: 'transport',
    category: 'Transport',
    spentMinor: 318000,
    limitMinor: 300000,
    thresholdPct: 80,
  },
];
