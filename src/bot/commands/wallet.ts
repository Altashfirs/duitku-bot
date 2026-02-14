import { Composer } from 'grammy';
import { eq } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { getWalletsByUser, createWallet, updateWallet } from '../../db/queries/wallets.js';
import { walletListKeyboard } from '../keyboards/index.js';
import { formatCurrency } from '../../utils/format.js';

export const walletCommand = new Composer<MyContext>();

// Helper to show wallet list
async function showWalletList(ctx: MyContext) {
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

  const userWallets = await getWalletsByUser(user.id);
  
  // Calculate total balance
  const totalBalance = userWallets.reduce((sum, w) => sum + w.balance, 0);

  await ctx.reply(
    `💰 *Daftar Wallet*\n\nTotal Saldo: ${formatCurrency(totalBalance)}\n\nPilih wallet untuk melihat detail atau edit:`,
    { 
      reply_markup: walletListKeyboard(userWallets),
      parse_mode: 'Markdown' 
    }
  );
}

walletCommand.command('wallet', async (ctx) => {
  ctx.session.lastCommand = 'wallet';
  ctx.session.step = null;
  await showWalletList(ctx);
});

// Handle text input for wallet name (add/edit)
walletCommand.on('message:text', async (ctx, next) => {
  const step = ctx.session.step;
  
  if (step === 'wallet_add_name') {
    const name = ctx.message.text;
    const pending = ctx.session.pendingWallet;
    
    if (!pending || !pending.type) {
      ctx.session.step = null;
      ctx.session.pendingWallet = null;
      return ctx.reply('Sesi kadaluarsa. Silakan ulangi proses tambah wallet.');
    }

    const userId = ctx.from?.id;
    if (!userId) return;

    // Get user
    const user = await getDb().query.users.findFirst({
      where: eq(users.telegram_id, String(userId))
    });

    if (!user) return;

    // Create wallet
    await createWallet({
      user_id: user.id,
      name: name,
      type: pending.type,
      balance: 0,
      is_active: 1
    });

    // Reset session
    ctx.session.step = null;
    ctx.session.pendingWallet = null;

    await ctx.reply(`Wallet *${name}* berhasil ditambah! 🎉`, { parse_mode: 'Markdown' });
    await showWalletList(ctx);

  } else if (step === 'wallet_edit_name') {
    const name = ctx.message.text;
    const pending = ctx.session.pendingWallet;
    
    if (!pending || !pending.id) {
      ctx.session.step = null;
      ctx.session.pendingWallet = null;
      return ctx.reply('Sesi kadaluarsa. Silakan ulangi proses edit wallet.');
    }

    // Update wallet
    await updateWallet(pending.id, { name: name });

    // Reset session
    ctx.session.step = null;
    ctx.session.pendingWallet = null;

    await ctx.reply(`Nama wallet berhasil diubah jadi *${name}*! ✅`, { parse_mode: 'Markdown' });
    await showWalletList(ctx);
    
  } else {
    // Pass to next handler if not handling wallet steps
    await next();
  }
});
