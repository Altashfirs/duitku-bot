import 'dotenv/config';
import { createBot } from './bot/index.js';
import { initDatabase } from './db/index.js';
import { startScheduler } from './services/scheduler.js';

async function main() {
  console.log('🚀 Starting DuitKu Bot...');

  const token = process.env.BOT_TOKEN;
  if (!token) {
    throw new Error('BOT_TOKEN environment variable is required');
  }

  initDatabase();
  console.log('✅ Database initialized');

  startScheduler();
  console.log('✅ Scheduler initialized');

  const bot = createBot(token);
  await bot.start({
    onStart: () => console.log('✅ DuitKu Bot is running!'),
  });
}

main().catch(console.error);
