import { eq, and, sql } from 'drizzle-orm';
import { getDb } from '../index.js';
import { wallets } from '../schema.js';
import type { NewWallet, Wallet } from '../schema.js';

export async function createWallet(data: NewWallet): Promise<Wallet | undefined> {
  const [wallet] = await getDb().insert(wallets).values(data).returning();
  return wallet;
}

export async function getWalletById(id: number): Promise<Wallet | undefined> {
  return await getDb().query.wallets.findFirst({
    where: eq(wallets.id, id),
  });
}

export async function getWalletsByUser(userId: number): Promise<Wallet[]> {
  return await getDb().query.wallets.findMany({
    where: eq(wallets.user_id, userId),
  });
}

export async function getWalletByName(userId: number, name: string): Promise<Wallet | undefined> {
  return await getDb().query.wallets.findFirst({
    where: and(eq(wallets.user_id, userId), eq(wallets.name, name)),
  });
}

export async function updateWallet(id: number, data: Partial<NewWallet>): Promise<Wallet | undefined> {
  const [updated] = await getDb()
    .update(wallets)
    .set(data)
    .where(eq(wallets.id, id))
    .returning();
  return updated;
}

export async function deleteWallet(id: number): Promise<Wallet | undefined> {
  const [deleted] = await getDb().delete(wallets).where(eq(wallets.id, id)).returning();
  return deleted;
}

export async function updateWalletBalance(id: number, amount: number): Promise<void> {
  await getDb()
    .update(wallets)
    .set({ balance: sql`${wallets.balance} + ${amount}` })
    .where(eq(wallets.id, id));
}
