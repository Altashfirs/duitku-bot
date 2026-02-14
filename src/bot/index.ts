import { Bot, session, GrammyError, HttpError } from 'grammy';
import type { Context, SessionFlavor } from 'grammy';
import type { SessionData } from '../types/index.js';
import { startCommand } from './commands/start.js';
import { walletCommand } from './commands/wallet.js';
import { transferCommand } from './commands/transfer.js';
import { categoryCommand } from './commands/category.js';
import { historyCommand } from './commands/history.js';
import { reportCommand } from './commands/report.js';
import { budgetCommand } from './commands/budget.js';
import { recurringCommand } from './commands/recurring.js';
import { savingsCommand } from './commands/savings.js';
import { callbackHandler } from './handlers/callback.js';
import { photoHandler } from './handlers/photo.js';
import { textHandler } from './handlers/text.js';

export type MyContext = Context & SessionFlavor<SessionData>;

export function createBot(token: string): Bot<MyContext> {
  const bot = new Bot<MyContext>(token);

  // Session middleware
  bot.use(session({
    initial: (): SessionData => ({
      pendingTransaction: null,
      editingTransactionId: null,
      pendingWallet: null,
      pendingTransfer: null,
      editingCategoryId: null,
      pendingCategoryType: null,
      pendingBudgetCategoryId: null,
      currentPage: 0,
      lastCommand: null,
      step: null,
    }),
  }));

  // Auth whitelist middleware
  bot.use(async (ctx, next) => {
    const allowedIds = process.env.ALLOWED_USER_IDS?.split(',').filter(Boolean) || [];
    if (allowedIds.length > 0 && ctx.from?.id) {
      if (!allowedIds.includes(String(ctx.from.id))) {
        await ctx.reply('Maaf, lo ga punya akses ke bot ini 🚫');
        return;
      }
    }
    await next();
  });

  // Register commands and handlers
  bot.use(startCommand);
  bot.use(walletCommand);
  bot.use(transferCommand);
  bot.use(categoryCommand);
  bot.use(historyCommand);
  bot.use(reportCommand);
  bot.use(budgetCommand);
  bot.use(recurringCommand);
  bot.use(savingsCommand);
  bot.use(callbackHandler);
  bot.use(photoHandler);
  bot.use(textHandler);

  // Error handler with error classification
  bot.catch(async (err) => {
    const ctx = err.ctx;
    const e = err.error;

    if (e instanceof GrammyError) {
      console.error(`Grammy API error [${e.error_code}]:`, e.description);
    } else if (e instanceof HttpError) {
      console.error('Network error:', e.message);
    } else {
      console.error('Unexpected error:', e);
    }

    try {
      await ctx.reply('Waduh, ada error nih 😅 Coba lagi ya!');
    } catch (replyErr) {
      console.error('Failed to send error reply:', replyErr);
    }
  });

  return bot;
}
