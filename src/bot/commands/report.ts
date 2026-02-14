import { Composer, InlineKeyboard, InputFile } from 'grammy';
import { eq } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { getTransactions } from '../../db/queries/transactions.js';
import { getWalletsByUser } from '../../db/queries/wallets.js';
import { getCategoriesByUser } from '../../db/queries/categories.js';
import { formatCurrency, formatDate } from '../../utils/format.js';
import { getStartOfDay, getEndOfDay, getStartOfMonth, getEndOfMonth } from '../../utils/date.js';
import { generatePieChart } from '../../services/charts.js';

export const reportCommand = new Composer<MyContext>();

// Helper to get user ID and ensure user exists
async function getUser(ctx: MyContext) {
  const userId = ctx.from?.id;
  if (!userId) return null;

  await seedDefaults(String(userId));
  
  const user = await getDb().query.users.findFirst({
    where: eq(users.telegram_id, String(userId))
  });
  
  return user;
}

export async function showReportMenu(ctx: MyContext) {
  const keyboard = new InlineKeyboard()
    .text('📅 Hari Ini', 'report_daily')
    .text('📆 Bulan Ini', 'report_monthly')
    .row()
    .text('📊 Perbandingan 3 Bulan', 'report_comparison');

  const message = '📊 *Menu Laporan*\n\nPilih jenis laporan yang mau dilihat:';

  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    } catch (e) {
      await ctx.reply(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    }
  } else {
    await ctx.reply(message, {
      reply_markup: keyboard,
      parse_mode: 'Markdown'
    });
  }
}

export async function showDailyReport(ctx: MyContext) {
  const user = await getUser(ctx);
  if (!user) {
    return ctx.reply('User not found');
  }

  const now = new Date();
  const start = getStartOfDay(now).toISOString();
  const end = getEndOfDay(now).toISOString();

  const [transactions, categories, wallets] = await Promise.all([
    getTransactions(user.id, { startDate: start, endDate: end }),
    getCategoriesByUser(user.id),
    getWalletsByUser(user.id)
  ]);

  const categoryMap = new Map(categories.map(c => [c.id, c.name]));
  const walletMap = new Map(wallets.map(w => [w.id, w.name]));

  let totalIncome = 0;
  let totalExpense = 0;
  const categoryBreakdown: Record<number, number> = {};

  for (const trx of transactions) {
    if (trx.type === 'income') {
      totalIncome += trx.amount;
    } else {
      totalExpense += trx.amount;
      categoryBreakdown[trx.category_id] = (categoryBreakdown[trx.category_id] || 0) + trx.amount;
    }
  }

  const net = totalIncome - totalExpense;
  const netSign = net >= 0 ? '+' : '';

  let message = `📅 *Laporan Hari Ini*\n📆 ${formatDate(now)}\n\n`;
  message += `💰 Pemasukan: ${formatCurrency(totalIncome)}\n`;
  message += `💸 Pengeluaran: ${formatCurrency(totalExpense)}\n`;
  message += `📊 Net: ${netSign}${formatCurrency(net)}\n\n`;

  if (transactions.length > 0) {
    message += `📋 *Detail Transaksi:*\n`;
    transactions.forEach((trx, index) => {
      const emoji = trx.type === 'income' ? '💰' : '💸';
      const catName = categoryMap.get(trx.category_id) || 'Lainnya';
      const walletName = walletMap.get(trx.wallet_id) || '-';
      message += `${index + 1}. ${emoji} ${trx.description} — ${formatCurrency(trx.amount)} (${catName}, ${walletName})\n`;
    });
    message += '\n';
  } else {
    message += `_Belum ada transaksi hari ini._\n\n`;
  }

  if (Object.keys(categoryBreakdown).length > 0) {
    message += `📁 *Pengeluaran per Kategori:*\n`;
    const sortedCategories = Object.entries(categoryBreakdown)
      .sort(([, a], [, b]) => b - a);

    for (const [catIdStr, amount] of sortedCategories) {
      const catId = Number(catIdStr);
      const name = categoryMap.get(catId) || 'Lainnya';
      const percentage = totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0;
      message += `${name}: ${formatCurrency(amount)} (${percentage}%)\n`;
    }
  }

  const keyboard = new InlineKeyboard()
    .text('📊 Lihat Chart', 'report_chart_daily')
    .text('🔙 Kembali ke Menu', 'menu_laporan');

  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    } catch (e) {
      await ctx.reply(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    }
  } else {
    await ctx.reply(message, {
      reply_markup: keyboard,
      parse_mode: 'Markdown'
    });
  }
}

export async function showMonthlyReport(ctx: MyContext) {
  const user = await getUser(ctx);
  if (!user) {
    return ctx.reply('User not found');
  }

  const now = new Date();
  const start = getStartOfMonth(now).toISOString();
  const end = getEndOfMonth(now).toISOString();

  const [transactions, categories, wallets] = await Promise.all([
    getTransactions(user.id, { startDate: start, endDate: end }),
    getCategoriesByUser(user.id),
    getWalletsByUser(user.id)
  ]);

  const categoryMap = new Map(categories.map(c => [c.id, c.name]));

  let totalIncome = 0;
  let totalExpense = 0;
  const categoryBreakdown: Record<number, number> = {};

  for (const trx of transactions) {
    if (trx.type === 'income') {
      totalIncome += trx.amount;
    } else {
      totalExpense += trx.amount;
      categoryBreakdown[trx.category_id] = (categoryBreakdown[trx.category_id] || 0) + trx.amount;
    }
  }

  const net = totalIncome - totalExpense;
  const netSign = net >= 0 ? '+' : '';
  const monthName = now.toLocaleString('id-ID', { month: 'long', year: 'numeric' });

  let message = `📆 *Laporan Bulan ${monthName}*\n\n`;
  message += `💰 Total Pemasukan: ${formatCurrency(totalIncome)}\n`;
  message += `💸 Total Pengeluaran: ${formatCurrency(totalExpense)}\n`;
  message += `📊 Net: ${netSign}${formatCurrency(net)}\n\n`;

  if (Object.keys(categoryBreakdown).length > 0) {
    message += `📁 *Pengeluaran per Kategori:*\n`;
    const sortedCategories = Object.entries(categoryBreakdown)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5);

    for (const [catIdStr, amount] of sortedCategories) {
      const catId = Number(catIdStr);
      const name = categoryMap.get(catId) || 'Lainnya';
      const percentage = totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0;
      message += `${name}: ${formatCurrency(amount)} (${percentage}%)\n`;
    }
    message += '\n';
  } else {
    message += `_Belum ada pengeluaran bulan ini._\n\n`;
  }

  message += `💳 *Saldo Wallet:*\n`;
  if (wallets.length > 0) {
    for (const wallet of wallets) {
      message += `${wallet.name}: ${formatCurrency(wallet.balance)}\n`;
    }
  } else {
    message += `_Belum ada wallet._\n`;
  }

  const keyboard = new InlineKeyboard()
    .text('📊 Lihat Chart', 'report_chart_monthly')
    .text('🔙 Kembali ke Menu', 'menu_laporan');

  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    } catch (e) {
      await ctx.reply(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    }
  } else {
    await ctx.reply(message, {
      reply_markup: keyboard,
      parse_mode: 'Markdown'
    });
  }
}

export async function showComparisonReport(ctx: MyContext) {
  const user = await getUser(ctx);
  if (!user) {
    return ctx.reply('User not found');
  }

  const months: Date[] = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    months.push(d);
  }
  months.reverse();

  const reportData = [];

  for (const date of months) {
    const start = getStartOfMonth(date).toISOString();
    const end = getEndOfMonth(date).toISOString();
    
    const trxs = await getTransactions(user.id, { startDate: start, endDate: end });
    
    let income = 0;
    let expense = 0;
    for (const t of trxs) {
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
    }

    reportData.push({
      month: date.toLocaleString('id-ID', { month: 'short', year: '2-digit' }),
      income,
      expense,
      net: income - expense
    });
  }

  let message = `📊 *Perbandingan 3 Bulan Terakhir*\n\n`;

  for (const data of reportData) {
    const netSign = data.net >= 0 ? '+' : '';
    message += `🗓 *${data.month}*\n`;
    message += `   💰 Masuk: ${formatCurrency(data.income)}\n`;
    message += `   💸 Keluar: ${formatCurrency(data.expense)}\n`;
    message += `   📊 Net: ${netSign}${formatCurrency(data.net)}\n\n`;
  }

  const keyboard = new InlineKeyboard().text('🔙 Kembali ke Menu', 'menu_laporan');

  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    } catch (e) {
      await ctx.reply(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    }
  } else {
    await ctx.reply(message, {
      reply_markup: keyboard,
      parse_mode: 'Markdown'
    });
  }
}

async function generateAndSendChart(ctx: MyContext, period: 'daily' | 'monthly') {
  await ctx.answerCallbackQuery({ text: 'Generating chart... ⏳' });
  
  const user = await getUser(ctx);
  if (!user) return;

  const now = new Date();
  let start: string;
  let end: string;
  let title: string;

  if (period === 'daily') {
    start = getStartOfDay(now).toISOString();
    end = getEndOfDay(now).toISOString();
    title = `Pengeluaran ${formatDate(now)}`;
  } else {
    start = getStartOfMonth(now).toISOString();
    end = getEndOfMonth(now).toISOString();
    title = `Pengeluaran ${now.toLocaleString('id-ID', { month: 'long', year: 'numeric' })}`;
  }

  const transactions = await getTransactions(user.id, { 
    startDate: start, 
    endDate: end, 
    type: 'expense' 
  });

  const categories = await getCategoriesByUser(user.id);
  const categoryMap = new Map(categories.map(c => [c.id, c.name]));

  if (transactions.length === 0) {
    return ctx.reply(`Belum ada pengeluaran untuk ${period === 'daily' ? 'hari ini' : 'bulan ini'}.`);
  }

  const categoryBreakdown: Record<number, number> = {};
  for (const trx of transactions) {
    categoryBreakdown[trx.category_id] = (categoryBreakdown[trx.category_id] || 0) + trx.amount;
  }

  const chartData = Object.entries(categoryBreakdown).map(([catId, amount]) => ({
    label: categoryMap.get(Number(catId)) || 'Lainnya',
    value: amount
  }));

  // Sort descending
  chartData.sort((a, b) => b.value - a.value);

  try {
    const buffer = await generatePieChart(chartData, title);
    await ctx.replyWithPhoto(new InputFile(buffer, `chart_${period}.png`), {
      caption: `📊 *${title}*`,
      parse_mode: 'Markdown'
    });
  } catch (error) {
    console.error('Chart error:', error);
    await ctx.reply('Maaf, gagal membuat chart. Coba lagi nanti ya! 🙏');
  }
}

reportCommand.callbackQuery('report_chart_daily', (ctx) => generateAndSendChart(ctx, 'daily'));
reportCommand.callbackQuery('report_chart_monthly', (ctx) => generateAndSendChart(ctx, 'monthly'));

reportCommand.command('laporan', async (ctx) => {
  ctx.session.lastCommand = 'laporan';
  ctx.session.step = null;
  await showReportMenu(ctx);
});