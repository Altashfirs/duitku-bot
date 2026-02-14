import { eq, sql } from 'drizzle-orm';
import { getDb } from '../index.js';
import { savings_goals } from '../schema.js';
import type { NewSavingsGoal, SavingsGoal } from '../schema.js';

export async function createSavingsGoal(data: NewSavingsGoal): Promise<SavingsGoal | undefined> {
  const [goal] = await getDb().insert(savings_goals).values(data).returning();
  return goal;
}

export async function getSavingsGoalById(id: number): Promise<SavingsGoal | undefined> {
  return await getDb().query.savings_goals.findFirst({
    where: eq(savings_goals.id, id),
  });
}

export async function getSavingsGoalsByUser(userId: number): Promise<SavingsGoal[]> {
  return await getDb().query.savings_goals.findMany({
    where: eq(savings_goals.user_id, userId),
  });
}

export async function updateSavingsGoal(id: number, data: Partial<NewSavingsGoal>): Promise<SavingsGoal | undefined> {
  const [updated] = await getDb()
    .update(savings_goals)
    .set(data)
    .where(eq(savings_goals.id, id))
    .returning();
  return updated;
}

export async function addSavingsAmount(id: number, amount: number): Promise<SavingsGoal | undefined> {
  const [updated] = await getDb()
    .update(savings_goals)
    .set({ current_amount: sql`${savings_goals.current_amount} + ${amount}` })
    .where(eq(savings_goals.id, id))
    .returning();
  return updated;
}

export async function markSavingsCompleted(id: number, isCompleted: boolean): Promise<SavingsGoal | undefined> {
  const [updated] = await getDb()
    .update(savings_goals)
    .set({ is_completed: isCompleted ? 1 : 0 })
    .where(eq(savings_goals.id, id))
    .returning();
  return updated;
}

export async function deleteSavingsGoal(id: number): Promise<SavingsGoal | undefined> {
  const [deleted] = await getDb().delete(savings_goals).where(eq(savings_goals.id, id)).returning();
  return deleted;
}
