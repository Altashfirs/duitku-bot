import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';
import { DEFAULT_WALLETS, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from '../utils/constants.js';

let db: BetterSQLite3Database<typeof schema> | null = null;

export function getDb() {
  if (db) return db;
  
  const dbPath = path.join(process.cwd(), 'data', 'duitku.db');
  // Ensure directory exists
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  
  const sqlite = new Database(dbPath);
  db = drizzle(sqlite, { schema });
  return db;
}

export function initDatabase() {
  const dbPath = path.join(process.cwd(), 'data', 'duitku.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  
  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');

  // Create tables
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_id TEXT NOT NULL UNIQUE,
      username TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS wallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      wallet_id INTEGER NOT NULL REFERENCES wallets(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      description TEXT,
      date TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      from_wallet_id INTEGER NOT NULL REFERENCES wallets(id),
      to_wallet_id INTEGER NOT NULL REFERENCES wallets(id),
      amount INTEGER NOT NULL,
      description TEXT,
      date TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      amount INTEGER NOT NULL,
      month INTEGER NOT NULL,
      year INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS savings_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      target_amount INTEGER NOT NULL,
      current_amount INTEGER NOT NULL DEFAULT 0,
      deadline TEXT,
      is_completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS recurring_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      wallet_id INTEGER NOT NULL REFERENCES wallets(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      description TEXT,
      frequency TEXT NOT NULL,
      next_run TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
  
  // Initialize db instance
  db = drizzle(sqlite, { schema });
}

export async function seedDefaults(telegramId: string) {
  const db = getDb();
  
  // Create user if not exists
  let user = await db.query.users.findFirst({
    where: (users, { eq }) => eq(users.telegram_id, telegramId),
  });
  
  if (!user) {
    const res = await db.insert(schema.users).values({ telegram_id: telegramId }).returning();
    user = res[0];
  }
  
  if (!user) throw new Error('Failed to create or find user');
  
  // Seed wallets
  const existingWallets = await db.query.wallets.findMany({
    where: (wallets, { eq }) => eq(wallets.user_id, user.id),
  });
  
  if (existingWallets.length === 0) {
    await db.insert(schema.wallets).values(
      DEFAULT_WALLETS.map(w => ({
        user_id: user!.id,
        name: w.name,
        type: w.type,
      }))
    );
  }
  
  // Seed categories
  const existingCategories = await db.query.categories.findMany({
    where: (categories, { eq }) => eq(categories.user_id, user.id),
  });
  
  if (existingCategories.length === 0) {
    const expenseCategories = DEFAULT_EXPENSE_CATEGORIES.map(name => ({
      user_id: user!.id,
      name,
      type: 'expense',
    }));
    
    const incomeCategories = DEFAULT_INCOME_CATEGORIES.map(name => ({
      user_id: user!.id,
      name,
      type: 'income',
    }));
    
    await db.insert(schema.categories).values([...expenseCategories, ...incomeCategories]);
  }
}
