import { Composer, InlineKeyboard } from 'grammy';
import { eq, and } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users, budgets } from '../../db/schema.js';
import { createOrUpdateBudget, getBudgetsByMonth, deleteBudget, getBudgetByCategory } from '../../db/queries/budgets.js';
import { getTransactionSum } from '../../db/queries/transactions.js';
import { getCategoriesByUser, getCategoryById } from '../../db/queries/categories.js';
import { formatCurrency, parseAmount } from '../../utils/format.js';

export const budgetCommand = new Composer<MyContext>();

// Helper to generate progress bar
function getProgressBar(percentage: number): string {
  const totalBars = 10;
  const filledBars = Math.min(Math.round((percentage / 100) * totalBars), totalBars);
  const emptyBars = totalBars - filledBars;
  const filled = '▓'.repeat(filledBars);
  const empty = '░'.repeat(emptyBars);
  return `${filled}${empty}`;
}

// Helper to show budget overview
export async function showBudgetOverview(ctx: MyContext) {
  const userId = ctx.from?.id;
  if (!userId) return;

  await seedDefaults(String(userId));
  const user = await getDb().query.users.findFirst({
    where: eq(users.telegram_id, String(userId))
  });

  if (!user) {
    await ctx.reply('User not found');
    return;
  }

  const now = new Date();
  const month = now.getMonth() + 1; // 1-12
  const year = now.getFullYear();
  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const monthName = monthNames[month - 1];

  // Get all budgets for this month
  const budgetList = await getBudgetsByMonth(user.id, month, year);
  
  // Get all categories to map names
  const categories = await getCategoriesByUser(user.id);
  const categoryMap = new Map(categories.map(c => [c.id, c.name]));

  let message = `💵 *Budget Bulan ${monthName} ${year}*\n\n`;
  let totalBudget = 0;
  let totalSpent = 0;

  if (budgetList.length === 0) {
    message += 'Belum ada budget yang diatur nih. Yuk atur dulu! 👇';
  } else {
    for (const budget of budgetList) {
      const catName = categoryMap.get(budget.category_id) || 'Unknown';
      
      const startDate = new Date(year, month - 1, 1).toISOString().split('T')[0];
      const endDate = new Date(year, month, 0).toISOString().split('T')[0];
      
      const spent = await getTransactionSum(user.id, {
        categoryId: budget.category_id,
        startDate,
        endDate,
        type: 'expense'
      });

      const percentage = budget.amount > 0 ? Math.round((spent / budget.amount) * 100) : 0;
      const isOver = spent > budget.amount;
      const remaining = budget.amount - spent;
      
      totalBudget += budget.amount;
      totalSpent += spent;

      message += `📁 ${catName}\n`;
      message += `   Budget: ${formatCurrency(budget.amount)}\n`;
      message += `   Terpakai: ${formatCurrency(spent)} (${percentage}%)${isOver ? ' ⚠️ OVER!' : ''}\n`;
      message += `   ${getProgressBar(percentage)} ${isOver ? '🔴' : ''}\n`;
      
      if (isOver) {
        message += `   Over: ${formatCurrency(Math.abs(remaining))}\n`;
      } else {
        message += `   Sisa: ${formatCurrency(remaining)}\n`;
      }
      message += `   🗑️ /hapus_budget_${budget.id}\n\n`;
    }

    message += `💰 *Total*\n`;
    message += `Total Budget: ${formatCurrency(totalBudget)}\n`;
    message += `Total Terpakai: ${formatCurrency(totalSpent)}\n`;
  }

  const keyboard = new InlineKeyboard()
    .text('➕ Atur Budget', 'budget_set');

  if (ctx.callbackQuery) {
    // If coming from main menu or internal navigation, edit
    // Check if message content is different to avoid API error
    try {
        await ctx.editMessageText(message, { parse_mode: 'Markdown', reply_markup: keyboard });
    } catch (e: any) {
        if (e.description?.includes('message is not modified')) {
             await ctx.answerCallbackQuery('Sudah paling update bos!');
        } else {
             throw e;
        }
    }
  } else {
    await ctx.reply(message, { parse_mode: 'Markdown', reply_markup: keyboard });
  }
}

// /budget command
budgetCommand.command('budget', async (ctx) => {
  ctx.session.lastCommand = 'budget';
  ctx.session.step = null;
  await showBudgetOverview(ctx);
});

// Callback for "Atur Budget" -> Show categories
budgetCommand.callbackQuery('budget_set', async (ctx) => {
  const userId = ctx.from?.id;
  if (!userId) return;
  
  await seedDefaults(String(userId));
  const user = await getDb().query.users.findFirst({
    where: eq(users.telegram_id, String(userId))
  });
  if (!user) return;

  // Show only expense categories
  const categories = await getCategoriesByUser(user.id, 'expense');
  
  const keyboard = new InlineKeyboard();
  let rowCount = 0;
  for (const cat of categories) {
    keyboard.text(cat.name, `budget_category_${cat.id}`);
    rowCount++;
    if (rowCount % 2 === 0) keyboard.row();
  }
  if (rowCount % 2 !== 0) keyboard.row();
  
  keyboard.text('❌ Batal', 'budget_cancel');

  await ctx.answerCallbackQuery();
  await ctx.editMessageText('Pilih kategori buat diatur budget-nya:', { reply_markup: keyboard });
});

// Callback for selecting a category -> Ask amount
budgetCommand.callbackQuery(/budget_category_(\d+)/, async (ctx) => {
  const catId = parseInt(ctx.match[1] || '0');
  const cat = await getCategoryById(catId);
  
  if (!cat) {
    await ctx.answerCallbackQuery('Kategori tidak ditemukan');
    return;
  }

  ctx.session.pendingBudgetCategoryId = catId;
  ctx.session.step = 'budget_set_amount';
  
  await ctx.answerCallbackQuery();
  await ctx.reply(`Oke, mau set budget berapa buat *${cat.name}* bulan ini? (contoh: 500rb)`, { parse_mode: 'Markdown' });
  try {
    await ctx.editMessageReplyMarkup({ reply_markup: undefined });
  } catch (e) {}
});

// Handle text input for budget amount
budgetCommand.on('message:text', async (ctx, next) => {
  if (ctx.session.step === 'budget_set_amount') {
    const amountStr = ctx.message.text;
    const amount = parseAmount(amountStr);
    
    if (amount <= 0) {
      await ctx.reply('Jumlahnya ga valid nih. Coba lagi ya (contoh: 500rb):');
      return;
    }

    const catId = ctx.session.pendingBudgetCategoryId;
    if (!catId) {
      ctx.session.step = null;
      await ctx.reply('Sesi kadaluarsa. Ulangi proses atur budget.');
      return;
    }

    const userId = ctx.from?.id;
    if (!userId) return;
    const user = await getDb().query.users.findFirst({
      where: eq(users.telegram_id, String(userId))
    });
    if (!user) return;

    const cat = await getCategoryById(catId);
    if (!cat) {
        await ctx.reply('Kategori ga ketemu.');
        return;
    }

    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();

    await createOrUpdateBudget({
      user_id: user.id,
      category_id: catId,
      amount: amount,
      month: month,
      year: year
    });

    ctx.session.step = null;
    ctx.session.pendingBudgetCategoryId = null;

    await ctx.reply(`Sip! Budget *${cat.name}* berhasil diatur jadi ${formatCurrency(amount)} per bulan! 👌`, { parse_mode: 'Markdown' });
    await showBudgetOverview(ctx);

  } else {
    await next();
  }
});

// Handle delete budget (via command link)
budgetCommand.hears(/^\/hapus_budget_(\d+)$/, async (ctx) => {
  const budgetId = parseInt(ctx.match[1] || '0');
  // Helper for delete confirmation
  const budget = await getDb().query.budgets.findFirst({
      where: eq(budgets.id, budgetId)
  });

  if (!budget) {
      await ctx.reply('Budget ga ketemu.');
      return;
  }

  const cat = await getCategoryById(budget.category_id);
  const catName = cat ? cat.name : 'Unknown';

  await ctx.reply(`Yakin mau hapus budget *${catName}*?`, {
      parse_mode: 'Markdown',
      reply_markup: new InlineKeyboard()
          .text('✅ Ya, Hapus', `budget_confirm_delete_${budgetId}`)
          .text('❌ Batal', 'budget_cancel')
  });
});

// Callback for confirming delete
budgetCommand.callbackQuery(/budget_confirm_delete_(\d+)/, async (ctx) => {
    const budgetId = parseInt(ctx.match[1] || '0');
    await deleteBudget(budgetId);
    await ctx.answerCallbackQuery('Budget berhasil dihapus!');
    await ctx.editMessageText('Budget berhasil dihapus! ✅');
});

// Callback for cancel
budgetCommand.callbackQuery('budget_cancel', async (ctx) => {
    ctx.session.step = null;
    ctx.session.pendingBudgetCategoryId = null;
    await ctx.answerCallbackQuery('Dibatalkan');
    await ctx.editMessageText('Operasi dibatalkan ❌');
});
