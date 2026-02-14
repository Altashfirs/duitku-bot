import { eq, and } from 'drizzle-orm';
import { getDb } from '../index.js';
import { budgets } from '../schema.js';
import type { NewBudget, Budget } from '../schema.js';

export async function createOrUpdateBudget(data: NewBudget): Promise<Budget | undefined> {
  const existing = await getDb().query.budgets.findFirst({
    where: and(
      eq(budgets.category_id, data.category_id),
      eq(budgets.month, data.month),
      eq(budgets.year, data.year)
    ),
  });

  if (existing) {
    const [updated] = await getDb()
      .update(budgets)
      .set({ amount: data.amount })
      .where(eq(budgets.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await getDb().insert(budgets).values(data).returning();
  return created;
}

export async function getBudgetById(id: number): Promise<Budget | undefined> {
  return await getDb().query.budgets.findFirst({
    where: eq(budgets.id, id),
  });
}

export async function getBudgetsByUser(userId: number): Promise<Budget[]> {
  return await getDb().query.budgets.findMany({
    where: eq(budgets.user_id, userId),
  });
}

export async function getBudgetsByMonth(userId: number, month: number, year: number): Promise<Budget[]> {
  return await getDb().query.budgets.findMany({
    where: and(
      eq(budgets.user_id, userId),
      eq(budgets.month, month),
      eq(budgets.year, year)
    ),
  });
}

export async function getBudgetByCategory(categoryId: number, month: number, year: number): Promise<Budget | undefined> {
  return await getDb().query.budgets.findFirst({
    where: and(
      eq(budgets.category_id, categoryId),
      eq(budgets.month, month),
      eq(budgets.year, year)
    ),
  });
}

export async function deleteBudget(id: number): Promise<Budget | undefined> {
  const [deleted] = await getDb().delete(budgets).where(eq(budgets.id, id)).returning();
  return deleted;
}
