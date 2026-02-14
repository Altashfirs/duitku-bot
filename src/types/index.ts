// ============================================================
// DuitKu Bot — Core TypeScript Types & Interfaces
// ============================================================

/** Transaction type: income or expense */
export type TransactionType = 'income' | 'expense';

/** Wallet type classification */
export type WalletType = 'bank' | 'ewallet' | 'cash';

/** Frequency for recurring transactions */
export type FrequencyType = 'daily' | 'weekly' | 'monthly';

/** Result from LLM parsing a natural language transaction */
export interface ParsedTransaction {
  amount: number;
  description: string;
  categoryName?: string;
  walletName?: string;
  type: TransactionType;
}

/** Temporary wallet data for add/edit flow */
export interface PendingWallet {
  id?: number;
  name?: string;
  type?: WalletType;
}

/** Temporary transfer data for transfer flow */
export interface PendingTransfer {
  fromWalletId?: number;
  toWalletId?: number;
  amount?: number;
}

/** grammY session data stored per user */
export interface SessionData {
  /** Transaction awaiting user confirmation */
  pendingTransaction?: ParsedTransaction | null;
  /** Transaction ID currently being edited */
  editingTransactionId?: number | null;
  /** Wallet being added or edited */
  pendingWallet?: PendingWallet | null;
  /** Transfer being created */
  pendingTransfer?: PendingTransfer | null;
  /** Category ID being edited */
  editingCategoryId?: number | null;
  /** Pending category type for add flow */
  pendingCategoryType?: string | null;
  /** Pending category ID for budget set flow */
  pendingBudgetCategoryId?: number | null;
  /** Recurring transaction being added */
  pendingRecurring?: {
    description?: string;
    amount?: number;
    frequency?: string;
    walletId?: number;
    categoryId?: number;
    type?: string;
  } | null;
  /** Savings goal being created */
  pendingSavingsGoal?: {
    name?: string;
    targetAmount?: number;
    deadline?: string;
  } | null;
  /** Savings action (deposit/withdraw) */
  pendingSavingsAction?: {
    goalId: number;
    type: 'deposit' | 'withdraw';
  } | null;
  /** Current page for paginated lists */
  currentPage: number;
  /** Last active command context */
  lastCommand?: string | null;
  /** Temporary state for multi-step flows */
  step?: string | null;
}

/** Wallet definition used in constants / seeding */
export interface WalletDefinition {
  name: string;
  type: WalletType;
}

/** Category definition used in constants / seeding */
export interface CategoryDefinition {
  name: string;
  type: TransactionType;
}
