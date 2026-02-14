import { Composer } from 'grammy';
import { eq } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { parseTransaction } from '../../services/llm.js';
import { getWalletsByUser } from '../../db/queries/wallets.js';
import { getCategoriesByUser } from '../../db/queries/categories.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { confirmTransactionKeyboard } from '../keyboards/index.js';
import { formatCurrency } from '../../utils/format.js';

export const textHandler = new Composer<MyContext>();

textHandler.on('message:text', async (ctx) => {
  const userId = ctx.from?.id;
  if (!userId) return;

  const text = ctx.message.text;
  if (text.startsWith('/')) return; // Ignore commands

  // Skip messages that are too short or too long for LLM parsing
  if (text.trim().length < 3) {
    await ctx.reply('Pesan terlalu pendek 😅 Coba ketik transaksi lengkap ya.\nContoh: makan siang 35k gopay');
    return;
  }
  if (text.length > 500) {
    await ctx.reply('Pesan terlalu panjang 😅 Coba singkat aja ya, max 500 karakter.');
    return;
  }

  try {
    // Ensure user exists and has defaults
    await seedDefaults(String(userId));

    // Get user from DB to get internal ID
    const user = await getDb().query.users.findFirst({
      where: eq(users.telegram_id, String(userId)),
    });

    if (!user) {
      await ctx.reply('Terjadi kesalahan sistem. Silakan coba lagi nanti.');
      return;
    }

    // Get user's wallets and categories
    const [userWallets, userCategories] = await Promise.all([
      getWalletsByUser(user.id),
      getCategoriesByUser(user.id),
    ]);

    // Format for LLM
    const walletNames = userWallets.map((w) => w.name);
    const categoryNames = userCategories.map((c) => ({ name: c.name, type: c.type }));

    // Send "typing" action or waiting message
    const waitMessage = await ctx.reply('Sebentar ya, gue baca dulu... 🧐');

    // Call LLM
    const parsed = await parseTransaction(text, walletNames, categoryNames);

    // Delete waiting message
    try {
      await ctx.api.deleteMessage(ctx.chat.id, waitMessage.message_id);
    } catch (e) {
      // Ignore delete error
    }

    if (!parsed) {
      // Clear any stale session state
      ctx.session.lastCommand = null;
      ctx.session.step = null;
      await ctx.reply(
        'Hmm, gue ga ngerti nih 🤔 Coba ketik ulang transaksi lo ya.\nContoh: makan siang 35k gopay'
      );
      return;
    }

    // Store in session
    ctx.session.pendingTransaction = parsed;

    // Format confirmation message
    const typeEmoji = parsed.type === 'income' ? '💰' : '💸';
    const typeText = parsed.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
    
    // Format amount
    const amountFormatted = formatCurrency(parsed.amount);

    // Escape markdown characters for description, category, wallet
    const escapeMarkdown = (text: string) => text.replace(/[_*`[\]]/g, '\\$&');

    const cleanDesc = escapeMarkdown(parsed.description);
    const cleanCat = escapeMarkdown(parsed.categoryName || 'Belum ditentukan');
    const cleanWallet = escapeMarkdown(parsed.walletName || 'Belum ditentukan');

    const message = `📝 *Konfirmasi Transaksi*

${typeEmoji} ${typeText}
📌 ${cleanDesc}
💰 ${amountFormatted}
📁 ${cleanCat}
💳 ${cleanWallet}

Simpan transaksi ini?`;

    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: confirmTransactionKeyboard(),
    });

  } catch (error) {
    console.error('Text handler error:', error);
    await ctx.reply('Waduh, ada error nih. Coba lagi ya! 😅');
  }
});