import { Composer, InlineKeyboard } from 'grammy';
import { eq, desc } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { getTransactions, getTransactionById, updateTransaction, deleteTransaction } from '../../db/queries/transactions.js';
import { getWalletsByUser, updateWalletBalance, getWalletById } from '../../db/queries/wallets.js';
import { getCategoriesByUser } from '../../db/queries/categories.js';
import { paginationKeyboard } from '../keyboards/index.js';
import { formatCurrency, formatDate } from '../../utils/format.js';
import { PAGE_SIZE } from '../../utils/constants.js';
import { parseTransaction } from '../../services/llm.js';

export const historyCommand = new Composer<MyContext>();

// Helper to show transaction list
export async function showTransactionHistory(ctx: MyContext, page: number = 0) {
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

  // Get total count (fetch all IDs for simplicity)
  // Note: For production with many records, use a count query instead.
  const allTransactions = await getTransactions(user.id);
  const totalTransactions = allTransactions.length;
  const totalPages = Math.ceil(totalTransactions / PAGE_SIZE);

  // Validate page
  if (page < 0) page = 0;
  if (page >= totalPages && totalPages > 0) page = totalPages - 1;

  const transactions = await getTransactions(user.id, {
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  if (transactions.length === 0 && page === 0) {
    const msg = 'Belum ada riwayat transaksi nih. Yuk mulai catat! 📝';
    if (ctx.callbackQuery) {
      // If called from callback (e.g. refresh), edit message
      try { await ctx.editMessageText(msg); } catch (e) {}
    } else {
      await ctx.reply(msg);
    }
    return;
  }

  // Fetch wallets and categories for lookup
  const userWallets = await getWalletsByUser(user.id);
  const userCategories = await getCategoriesByUser(user.id);
  
  const walletMap = new Map(userWallets.map(w => [w.id, w.name]));
  const categoryMap = new Map(userCategories.map(c => [c.id, c.name]));

  let message = `📋 *Riwayat Transaksi* (Halaman ${page + 1}/${totalPages || 1})\n\n`;
  
  const keyboard = new InlineKeyboard();

  for (let i = 0; i < transactions.length; i++) {
    const trx = transactions[i];
    if (!trx) continue;
    
    const emoji = trx.type === 'income' ? '💰' : '💸';
    const amountStr = formatCurrency(trx.amount);
    const dateStr = formatDate(new Date(trx.date));
    const walletName = walletMap.get(trx.wallet_id) || 'Unknown';
    const categoryName = categoryMap.get(trx.category_id) || 'Unknown';
    const desc = trx.description || 'Tanpa keterangan';

    // Display index
    const displayIndex = (page * PAGE_SIZE) + i + 1;

    message += `${displayIndex}. ${emoji} ${desc} — ${amountStr}\n`;
    message += `   📁 ${categoryName} | 💳 ${walletName} | 📅 ${dateStr}\n\n`;

    // Add row for this transaction
    keyboard.text(`✏️ Edit #${displayIndex}`, `history_edit_${trx.id}`);
    keyboard.text(`🗑️ Hapus #${displayIndex}`, `history_delete_${trx.id}`);
    keyboard.row();
  }

  // Add pagination
  if (totalPages > 1) {
    const navRow = paginationKeyboard(page, totalPages, 'history');
    keyboard.inline_keyboard.push(...navRow.inline_keyboard);
  }

  // Update session
  ctx.session.currentPage = page;

  // Send or edit message
  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(message, {
        reply_markup: keyboard,
        parse_mode: 'Markdown'
      });
    } catch (e) {
      await ctx.answerCallbackQuery();
    }
  } else {
    await ctx.reply(message, {
      reply_markup: keyboard,
      parse_mode: 'Markdown'
    });
  }
}

historyCommand.command('riwayat', async (ctx) => {
  ctx.session.lastCommand = 'riwayat';
  ctx.session.step = null;
  ctx.session.currentPage = 0;
  await showTransactionHistory(ctx, 0);
});

// Handle edit text input
historyCommand.on('message:text', async (ctx, next) => {
  if (ctx.session.step === 'history_edit' && ctx.session.editingTransactionId) {
    const text = ctx.message.text;
    const trxId = ctx.session.editingTransactionId;
    const userId = ctx.from?.id;
    
    if (!userId) return;

    // Retrieve user for queries
    await seedDefaults(String(userId));
    const user = await getDb().query.users.findFirst({
       where: eq(users.telegram_id, String(userId))
    });
    if (!user) return;

    const trx = await getTransactionById(trxId);
    if (!trx) {
      ctx.session.step = null;
      ctx.session.editingTransactionId = null;
      return ctx.reply('Transaksi tidak ditemukan.');
    }

    // Helper message
    const waitMsg = await ctx.reply('Sebentar, lagi diproses... ⏳');

    // Get context for LLM
    const [userWallets, userCategories] = await Promise.all([
      getWalletsByUser(user.id),
      getCategoriesByUser(user.id),
    ]);

    const walletNames = userWallets.map((w) => w.name);
    const categoryNames = userCategories.map((c) => ({ name: c.name, type: c.type }));

    // Parse with LLM
    const parsed = await parseTransaction(text, walletNames, categoryNames);

    try {
       await ctx.api.deleteMessage(ctx.chat.id, waitMsg.message_id);
    } catch (e) {}

    if (!parsed) {
       return ctx.reply('Gagal memproses. Harap masukkan deskripsi dan jumlah (contoh: Makan siang 50rb).');
    }

    const amount = parsed.amount;
    const description = parsed.description;
    const newType = parsed.type;

    // Update logic
    const oldAmount = trx.amount;
    const oldType = trx.type; 
    const oldWalletId = trx.wallet_id;
    const oldCategoryId = trx.category_id;

    // Determine new wallet/category
    let newWalletId = oldWalletId;
    if (parsed.walletName) {
       const w = userWallets.find(w => w.name.toLowerCase() === parsed.walletName?.toLowerCase());
       if (w) newWalletId = w.id;
    }

    let newCategoryId = oldCategoryId;
    if (parsed.categoryName) {
       const c = userCategories.find(c => c.name.toLowerCase() === parsed.categoryName?.toLowerCase() && c.type === newType);
       if (c) newCategoryId = c.id;
    }

    // Revert old balance
    if (oldType === 'expense') {
       await updateWalletBalance(oldWalletId, oldAmount);
    } else {
       await updateWalletBalance(oldWalletId, -oldAmount);
    }

    // Apply new balance
    if (newType === 'expense') {
       await updateWalletBalance(newWalletId, -amount);
    } else {
       await updateWalletBalance(newWalletId, amount);
    }

    // Update transaction
    await updateTransaction(trxId, {
       amount: amount,
       description: description,
       type: newType,
       wallet_id: newWalletId,
       category_id: newCategoryId,
       updated_at: new Date().toISOString()
    });

    ctx.session.step = null;
    ctx.session.editingTransactionId = null;

    await ctx.reply(`✅ Transaksi berhasil diupdate!\n\n${description} — ${formatCurrency(amount)}`);
    await showTransactionHistory(ctx, ctx.session.currentPage);

  } else {
    await next();
  }
});