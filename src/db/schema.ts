import { sql } from 'drizzle-orm';
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  telegram_id: text('telegram_id').unique().notNull(),
  username: text('username'),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const wallets = sqliteTable('wallets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  user_id: integer('user_id').references(() => users.id).notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(),
  balance: integer('balance').notNull().default(0),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  user_id: integer('user_id').references(() => users.id).notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const transactions = sqliteTable('transactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  user_id: integer('user_id').references(() => users.id).notNull(),
  wallet_id: integer('wallet_id').references(() => wallets.id).notNull(),
  category_id: integer('category_id').references(() => categories.id).notNull(),
  type: text('type').notNull(),
  amount: integer('amount').notNull(),
  description: text('description'),
  date: text('date').notNull(),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updated_at: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
});

export const transfers = sqliteTable('transfers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  user_id: integer('user_id').references(() => users.id).notNull(),
  from_wallet_id: integer('from_wallet_id').references(() => wallets.id).notNull(),
  to_wallet_id: integer('to_wallet_id').references(() => wallets.id).notNull(),
  amount: integer('amount').notNull(),
  description: text('description'),
  date: text('date').notNull(),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const budgets = sqliteTable('budgets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  user_id: integer('user_id').references(() => users.id).notNull(),
  category_id: integer('category_id').references(() => categories.id).notNull(),
  amount: integer('amount').notNull(),
  month: integer('month').notNull(),
  year: integer('year').notNull(),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const savings_goals = sqliteTable('savings_goals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  user_id: integer('user_id').references(() => users.id).notNull(),
  name: text('name').notNull(),
  target_amount: integer('target_amount').notNull(),
  current_amount: integer('current_amount').notNull().default(0),
  deadline: text('deadline'),
  is_completed: integer('is_completed').notNull().default(0),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const recurring_transactions = sqliteTable('recurring_transactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  user_id: integer('user_id').references(() => users.id).notNull(),
  wallet_id: integer('wallet_id').references(() => wallets.id).notNull(),
  category_id: integer('category_id').references(() => categories.id).notNull(),
  type: text('type').notNull(),
  amount: integer('amount').notNull(),
  description: text('description'),
  frequency: text('frequency').notNull(),
  next_run: text('next_run').notNull(),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Wallet = typeof wallets.$inferSelect;
export type NewWallet = typeof wallets.$inferInsert;

export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;

export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;

export type Transfer = typeof transfers.$inferSelect;
export type NewTransfer = typeof transfers.$inferInsert;

export type Budget = typeof budgets.$inferSelect;
export type NewBudget = typeof budgets.$inferInsert;

export type SavingsGoal = typeof savings_goals.$inferSelect;
export type NewSavingsGoal = typeof savings_goals.$inferInsert;

export type RecurringTransaction = typeof recurring_transactions.$inferSelect;
export type NewRecurringTransaction = typeof recurring_transactions.$inferInsert;
