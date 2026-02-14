import { Composer } from 'grammy';
import { eq } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { getWalletsByUser, getWalletById } from '../../db/queries/wallets.js';
import { transferWalletKeyboard, confirmTransferKeyboard } from '../keyboards/index.js';
import { formatCurrency, parseAmount } from '../../utils/format.js';

export const transferCommand = new Composer<MyContext>();

transferCommand.command('transfer', async (ctx) => {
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

  const wallets = await getWalletsByUser(user.id);
  if (wallets.length < 2) {
    return ctx.reply('Lo butuh minimal 2 wallet buat transfer antar dompet! 😅');
  }

  ctx.session.lastCommand = 'transfer';
  ctx.session.step = 'transfer_source';
  ctx.session.pendingTransfer = {}; // Start fresh

  await ctx.reply('Pilih wallet ASAL (sumber duit):', {
    reply_markup: transferWalletKeyboard(wallets)
  });
});

transferCommand.on('message:text', async (ctx, next) => {
  if (ctx.session.step === 'transfer_amount') {
    const text = ctx.message.text;
    const amount = parseAmount(text);
    
    if (amount <= 0) {
      return ctx.reply('Jumlahnya ga valid nih. Masukin angka yang bener ya! (contoh: 50rb)');
    }

    const pending = ctx.session.pendingTransfer;
    if (!pending || !pending.fromWalletId || !pending.toWalletId) {
      ctx.session.step = null;
      ctx.session.pendingTransfer = null;
      return ctx.reply('Sesi transfer kadaluarsa. Ulangi command /transfer ya.');
    }

    // Check balance
    const fromWallet = await getWalletById(pending.fromWalletId);
    if (!fromWallet) return ctx.reply('Wallet asal ga ketemu.');

    if (fromWallet.balance < amount) {
        return ctx.reply(`Saldo di ${fromWallet.name} cuma ${formatCurrency(fromWallet.balance)}. Kurang nih! 😅`);
    }
    
    // Store amount
    ctx.session.pendingTransfer!.amount = amount;
    
    const toWallet = await getWalletById(pending.toWalletId);
    if (!toWallet) return ctx.reply('Wallet tujuan ga ketemu.');

    await ctx.reply(
      `Konfirmasi Transfer:\n\n` +
      `Dari: *${fromWallet.name}*\n` +
      `Ke: *${toWallet.name}*\n` +
      `Jumlah: *${formatCurrency(amount)}*\n\nYakin mau kirim?`,
      {
        parse_mode: 'Markdown',
        reply_markup: confirmTransferKeyboard()
      }
    );
  } else {
    await next();
  }
});
