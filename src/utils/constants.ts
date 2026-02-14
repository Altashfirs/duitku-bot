// ============================================================
// DuitKu Bot — Default Constants
// ============================================================

import type { WalletDefinition } from '../types/index.js';

/** Default wallets seeded on first run */
export const DEFAULT_WALLETS: WalletDefinition[] = [
  { name: 'BCA', type: 'bank' },
  { name: 'SeaBank', type: 'bank' },
  { name: 'BNI', type: 'bank' },
  { name: 'ShopeePay', type: 'ewallet' },
  { name: 'GoPay', type: 'ewallet' },
  { name: 'DANA', type: 'ewallet' },
  { name: 'OVO', type: 'ewallet' },
  { name: 'Cash', type: 'cash' },
];

/** Default expense categories */
export const DEFAULT_EXPENSE_CATEGORIES: string[] = [
  'Makanan',
  'Transportasi',
  'Belanja',
  'Tagihan',
  'Hiburan',
  'Kesehatan',
  'Pendidikan',
  'Lainnya',
];

/** Default income categories */
export const DEFAULT_INCOME_CATEGORIES: string[] = [
  'Gaji',
  'Freelance',
  'Investasi',
  'Hadiah',
  'Lainnya',
];

/** Items per page for paginated lists */
export const PAGE_SIZE = 10;
