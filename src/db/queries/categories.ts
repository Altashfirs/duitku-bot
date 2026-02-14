import { eq, and } from 'drizzle-orm';
import { getDb } from '../index.js';
import { categories } from '../schema.js';
import type { NewCategory, Category } from '../schema.js';

export async function createCategory(data: NewCategory): Promise<Category | undefined> {
  const [category] = await getDb().insert(categories).values(data).returning();
  return category;
}

export async function getCategoryById(id: number): Promise<Category | undefined> {
  return await getDb().query.categories.findFirst({
    where: eq(categories.id, id),
  });
}

export async function getCategoriesByUser(userId: number, type?: string): Promise<Category[]> {
  const conditions = [eq(categories.user_id, userId)];
  if (type) {
    conditions.push(eq(categories.type, type));
  }
  return await getDb().query.categories.findMany({
    where: and(...conditions),
  });
}

export async function getCategoryByName(userId: number, name: string, type: string): Promise<Category | undefined> {
  return await getDb().query.categories.findFirst({
    where: and(eq(categories.user_id, userId), eq(categories.name, name), eq(categories.type, type)),
  });
}

export async function updateCategory(id: number, data: Partial<NewCategory>): Promise<Category | undefined> {
  const [updated] = await getDb()
    .update(categories)
    .set(data)
    .where(eq(categories.id, id))
    .returning();
  return updated;
}

export async function deleteCategory(id: number): Promise<Category | undefined> {
  const [deleted] = await getDb().delete(categories).where(eq(categories.id, id)).returning();
  return deleted;
}
