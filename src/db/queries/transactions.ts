import { eq, and, desc, between, sql } from 'drizzle-orm';
import { getDb } from '../index.js';
import { transactions } from '../schema.js';
import type { NewTransaction, Transaction } from '../schema.js';

export async function createTransaction(data: NewTransaction): Promise<Transaction | undefined> {
  const [transaction] = await getDb().insert(transactions).values(data).returning();
  return transaction;
}

export async function getTransactionById(id: number): Promise<Transaction | undefined> {
  return await getDb().query.transactions.findFirst({
    where: eq(transactions.id, id),
  });
}

export async function getTransactions(
  userId: number,
  options?: {
    limit?: number;
    offset?: number;
    type?: string;
    categoryId?: number;
    walletId?: number;
    startDate?: string;
    endDate?: string;
  }
): Promise<Transaction[]> {
  const conditions = [eq(transactions.user_id, userId)];
  
  if (options?.type) {
    conditions.push(eq(transactions.type, options.type));
  }
  if (options?.categoryId) {
    conditions.push(eq(transactions.category_id, options.categoryId));
  }
  if (options?.walletId) {
    conditions.push(eq(transactions.wallet_id, options.walletId));
  }
  if (options?.startDate && options?.endDate) {
    conditions.push(between(transactions.date, options.startDate, options.endDate));
  }
  
  return await getDb().query.transactions.findMany({
    where: and(...conditions),
    limit: options?.limit,
    offset: options?.offset,
    orderBy: [desc(transactions.date), desc(transactions.created_at)],
  });
}

export async function updateTransaction(id: number, data: Partial<NewTransaction>): Promise<Transaction | undefined> {
  const [updated] = await getDb()
    .update(transactions)
    .set({ ...data, updated_at: sql`CURRENT_TIMESTAMP` })
    .where(eq(transactions.id, id))
    .returning();
  return updated;
}

export async function deleteTransaction(id: number): Promise<Transaction | undefined> {
  const [deleted] = await getDb().delete(transactions).where(eq(transactions.id, id)).returning();
  return deleted;
}

export async function getTransactionSum(
  userId: number,
  options?: {
    type?: string;
    categoryId?: number;
    walletId?: number;
    startDate?: string;
    endDate?: string;
  }
): Promise<number> {
  const conditions = [eq(transactions.user_id, userId)];
  
  if (options?.type) {
    conditions.push(eq(transactions.type, options.type));
  }
  if (options?.categoryId) {
    conditions.push(eq(transactions.category_id, options.categoryId));
  }
  if (options?.walletId) {
    conditions.push(eq(transactions.wallet_id, options.walletId));
  }
  if (options?.startDate && options?.endDate) {
    conditions.push(between(transactions.date, options.startDate, options.endDate));
  }
  
  const result = await getDb()
    .select({ total: sql<number>`sum(${transactions.amount})` })
    .from(transactions)
    .where(and(...conditions));
    
  return result[0]?.total || 0;
}
