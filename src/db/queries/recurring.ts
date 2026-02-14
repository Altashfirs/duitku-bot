import { eq, and, lte } from 'drizzle-orm';
import { getDb } from '../index.js';
import { recurring_transactions } from '../schema.js';
import type { NewRecurringTransaction, RecurringTransaction } from '../schema.js';

export async function createRecurringTransaction(data: NewRecurringTransaction): Promise<RecurringTransaction | undefined> {
  const [recurring] = await getDb().insert(recurring_transactions).values(data).returning();
  return recurring;
}

export async function getRecurringTransactionById(id: number): Promise<RecurringTransaction | undefined> {
  return await getDb().query.recurring_transactions.findFirst({
    where: eq(recurring_transactions.id, id),
  });
}

export async function getRecurringTransactionsByUser(userId: number): Promise<RecurringTransaction[]> {
  return await getDb().query.recurring_transactions.findMany({
    where: eq(recurring_transactions.user_id, userId),
  });
}

export async function updateRecurringTransaction(id: number, data: Partial<NewRecurringTransaction>): Promise<RecurringTransaction | undefined> {
  const [updated] = await getDb()
    .update(recurring_transactions)
    .set(data)
    .where(eq(recurring_transactions.id, id))
    .returning();
  return updated;
}

export async function deleteRecurringTransaction(id: number): Promise<RecurringTransaction | undefined> {
  const [deleted] = await getDb().delete(recurring_transactions).where(eq(recurring_transactions.id, id)).returning();
  return deleted;
}

export async function getDueRecurringTransactions(date: string): Promise<RecurringTransaction[]> {
  return await getDb().query.recurring_transactions.findMany({
    where: and(
      lte(recurring_transactions.next_run, date),
      eq(recurring_transactions.is_active, 1)
    ),
  });
}

export async function updateNextRun(id: number, nextRun: string): Promise<RecurringTransaction | undefined> {
  const [updated] = await getDb()
    .update(recurring_transactions)
    .set({ next_run: nextRun })
    .where(eq(recurring_transactions.id, id))
    .returning();
  return updated;
}
