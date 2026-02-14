import { Composer, InlineKeyboard } from 'grammy';
import { eq } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { 
  createSavingsGoal, 
  getSavingsGoalsByUser, 
  getSavingsGoalById, 
  addSavingsAmount, 
  deleteSavingsGoal,
  markSavingsCompleted
} from '../../db/queries/savings.js';
import { formatCurrency, parseAmount, formatDate } from '../../utils/format.js';

export const savingsCommand = new Composer<MyContext>();

// Helper to generate progress bar
function getProgressBar(percentage: number): string {
  const totalBars = 10;
  const filledBars = Math.min(Math.round((percentage / 100) * totalBars), totalBars);
  const emptyBars = totalBars - filledBars;
  const filled = '▓'.repeat(filledBars);
  const empty = '░'.repeat(emptyBars);
  return `${filled}${empty}`;
}

// Show savings overview
export async function showSavingsOverview(ctx: MyContext) {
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

  const goals = await getSavingsGoalsByUser(user.id);

  let message = `🎯 *Target Tabungan*\n\n`;

  if (goals.length === 0) {
    message += 'Belum ada target tabungan nih. Yuk mulai nabung buat masa depan! 👇';
  } else {
    for (const goal of goals) {
      const percentage = goal.target_amount > 0 
        ? Math.round((goal.current_amount / goal.target_amount) * 100) 
        : 0;
      
      const remaining = Math.max(0, goal.target_amount - goal.current_amount);
      const isCompleted = goal.is_completed || (goal.current_amount >= goal.target_amount);

      message += `📌 ${goal.name} ${isCompleted ? '✅ COMPLETED!' : ''}\n`;
      message += `   Target: ${formatCurrency(goal.target_amount)}\n`;
      message += `   Terkumpul: ${formatCurrency(goal.current_amount)} (${percentage}%)\n`;
      if (!isCompleted) {
        message += `   ${getProgressBar(percentage)}\n`;
        message += `   Kurang: ${formatCurrency(remaining)}\n`;
        if (goal.deadline) {
          try {
            const deadlineDate = new Date(goal.deadline);
            if (!isNaN(deadlineDate.getTime())) {
                message += `   📅 Deadline: ${formatDate(deadlineDate)}\n`;
            }
          } catch (e) {}
        }
      }
      
      message += `   👉 /tabungan_aksi_${goal.id}\n\n`;
    }
  }

  const keyboard = new InlineKeyboard()
    .text('➕ Buat Target Baru', 'savings_new')
    .row()
    .text('🔙 Menu Utama', 'menu_main');

  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(message, { parse_mode: 'Markdown', reply_markup: keyboard });
    } catch (e: any) {
      if (!e.description?.includes('message is not modified')) {
        await ctx.reply(message, { parse_mode: 'Markdown', reply_markup: keyboard });
      }
    }
  } else {
    await ctx.reply(message, { parse_mode: 'Markdown', reply_markup: keyboard });
  }
}

// Command handler
savingsCommand.command('tabungan', async (ctx) => {
  ctx.session.lastCommand = 'tabungan';
  ctx.session.step = null;
  await showSavingsOverview(ctx);
});

// Create new goal flow: Step 1 Name
savingsCommand.callbackQuery('savings_new', async (ctx) => {
  ctx.session.step = 'savings_new_name';
  ctx.session.pendingSavingsGoal = {};
  
  await ctx.answerCallbackQuery();
  await ctx.reply('Oke, mau nabung buat apa? (contoh: iPhone 16, Nikah, Liburan)', { 
    reply_markup: { remove_keyboard: true } 
  });
});

// Handle goal actions (Deposit/Withdraw/Delete)
savingsCommand.hears(/^\/tabungan_aksi_(\d+)$/, async (ctx) => {
  const goalId = parseInt(ctx.match[1] || '0');
  const goal = await getSavingsGoalById(goalId);

  if (!goal) {
    await ctx.reply('Target tabungan tidak ditemukan.');
    return;
  }

  const keyboard = new InlineKeyboard()
    .text('💰 Tambah Duit', `savings_deposit_${goalId}`)
    .text('💸 Tarik', `savings_withdraw_${goalId}`)
    .row()
    .text('🗑️ Hapus', `savings_delete_${goalId}`)
    .row()
    .text('❌ Batal', 'savings_cancel');

  await ctx.reply(`Mau ngapain sama tabungan *${goal.name}*?`, {
    parse_mode: 'Markdown',
    reply_markup: keyboard
  });
});

// Handle Deposit
savingsCommand.callbackQuery(/^savings_deposit_(\d+)$/, async (ctx) => {
  const goalId = parseInt(ctx.match[1] || '0');
  const goal = await getSavingsGoalById(goalId);

  if (!goal) {
    await ctx.answerCallbackQuery('Target tidak ditemukan');
    return;
  }

  ctx.session.pendingSavingsAction = {
    goalId,
    type: 'deposit'
  };
  ctx.session.step = 'savings_action_amount';

  await ctx.answerCallbackQuery();
  await ctx.reply(`Sip, mau nambahin berapa ke *${goal.name}*? (contoh: 500rb)`, { parse_mode: 'Markdown' });
  try { await ctx.editMessageReplyMarkup({ reply_markup: undefined }); } catch (e) {}
});

// Handle Withdraw
savingsCommand.callbackQuery(/^savings_withdraw_(\d+)$/, async (ctx) => {
  const goalId = parseInt(ctx.match[1] || '0');
  const goal = await getSavingsGoalById(goalId);

  if (!goal) {
    await ctx.answerCallbackQuery('Target tidak ditemukan');
    return;
  }

  ctx.session.pendingSavingsAction = {
    goalId,
    type: 'withdraw'
  };
  ctx.session.step = 'savings_action_amount';

  await ctx.answerCallbackQuery();
  await ctx.reply(`Oke, mau tarik berapa dari *${goal.name}*? (contoh: 100rb)`, { parse_mode: 'Markdown' });
  try { await ctx.editMessageReplyMarkup({ reply_markup: undefined }); } catch (e) {}
});

// Handle Delete confirmation
savingsCommand.callbackQuery(/^savings_delete_(\d+)$/, async (ctx) => {
  const goalId = parseInt(ctx.match[1] || '0');
  const goal = await getSavingsGoalById(goalId);

  if (!goal) {
    await ctx.answerCallbackQuery('Target tidak ditemukan');
    return;
  }

  await ctx.answerCallbackQuery();
  await ctx.reply(`Yakin mau hapus target *${goal.name}*? Uang yang udah terkumpul (${formatCurrency(goal.current_amount)}) bakal ilang dari catatan lho!`, {
    parse_mode: 'Markdown',
    reply_markup: new InlineKeyboard()
      .text('✅ Ya, Hapus', `savings_confirm_delete_${goalId}`)
      .text('❌ Batal', 'savings_cancel')
  });
});

// Handle Delete execution
savingsCommand.callbackQuery(/^savings_confirm_delete_(\d+)$/, async (ctx) => {
  const goalId = parseInt(ctx.match[1] || '0');
  await deleteSavingsGoal(goalId);
  await ctx.answerCallbackQuery('Target berhasil dihapus!');
  await ctx.editMessageText('Target tabungan berhasil dihapus! ✅');
  
  // Refresh overview after a moment
  setTimeout(() => showSavingsOverview(ctx), 1500);
});

// Handle Cancel
savingsCommand.callbackQuery('savings_cancel', async (ctx) => {
  ctx.session.step = null;
  ctx.session.pendingSavingsGoal = null;
  ctx.session.pendingSavingsAction = null;
  await ctx.answerCallbackQuery('Dibatalkan');
  await ctx.editMessageText('Operasi dibatalkan ❌');
});

// Text handler for inputs
savingsCommand.on('message:text', async (ctx, next) => {
  const text = ctx.message.text;
  const step = ctx.session.step;

  // Flow: Create New Goal
  if (step === 'savings_new_name') {
    if (!ctx.session.pendingSavingsGoal) ctx.session.pendingSavingsGoal = {};
    ctx.session.pendingSavingsGoal.name = text;
    
    ctx.session.step = 'savings_new_target';
    await ctx.reply(`Targetnya berapa duit buat *${text}*? (contoh: 15jt)`, { parse_mode: 'Markdown' });
    return;
  }

  if (step === 'savings_new_target') {
    const amount = parseAmount(text);
    if (amount <= 0) {
      await ctx.reply('Target harus lebih dari 0. Coba lagi ya:');
      return;
    }

    if (!ctx.session.pendingSavingsGoal) {
      ctx.session.step = null;
      await ctx.reply('Sesi kadaluarsa. Ulangi proses.');
      return;
    }

    ctx.session.pendingSavingsGoal.targetAmount = amount;
    ctx.session.step = 'savings_new_deadline';
    
    await ctx.reply('Kapan deadline-nya? (format: DD-MM-YYYY, atau ketik "skip" kalau santai)');
    return;
  }

  if (step === 'savings_new_deadline') {
    let deadline: string | null = null;
    
    if (text.toLowerCase() !== 'skip' && text.toLowerCase() !== '-') {
      // Parse date DD-MM-YYYY
      const parts = text.split(/[-/]/);
      if (parts.length === 3) {
        const day = parseInt(parts[0]!);
        const month = parseInt(parts[1]!) - 1; // JS months are 0-indexed
        const year = parseInt(parts[2]!);
        const date = new Date(year, month, day);
        
        if (!isNaN(date.getTime())) {
          deadline = date.toISOString();
        } else {
          await ctx.reply('Format tanggal salah. Pake format DD-MM-YYYY (contoh: 31-12-2025) atau ketik "skip".');
          return;
        }
      } else {
        await ctx.reply('Format tanggal salah. Pake format DD-MM-YYYY (contoh: 31-12-2025) atau ketik "skip".');
        return;
      }
    }

    const pending = ctx.session.pendingSavingsGoal;
    if (!pending || !pending.name || !pending.targetAmount) {
      ctx.session.step = null;
      await ctx.reply('Data tidak lengkap. Ulangi proses.');
      return;
    }

    const userId = ctx.from?.id;
    if (!userId) return;

    await seedDefaults(String(userId));
    const user = await getDb().query.users.findFirst({
      where: eq(users.telegram_id, String(userId))
    });

    if (!user) return;

    await createSavingsGoal({
      user_id: user.id,
      name: pending.name,
      target_amount: pending.targetAmount,
      current_amount: 0,
      deadline: deadline || null,
      is_completed: 0
    });

    ctx.session.step = null;
    ctx.session.pendingSavingsGoal = null;

    await ctx.reply(`Mantap! Target *${pending.name}* berhasil dibuat! Semangat nabungnya! 💪`, { parse_mode: 'Markdown' });
    await showSavingsOverview(ctx);
    return;
  }

  // Flow: Deposit / Withdraw
  if (step === 'savings_action_amount') {
    const amount = parseAmount(text);
    if (amount <= 0) {
      await ctx.reply('Nominal harus lebih dari 0. Coba lagi ya:');
      return;
    }

    const action = ctx.session.pendingSavingsAction;
    if (!action) {
      ctx.session.step = null;
      await ctx.reply('Sesi kadaluarsa.');
      return;
    }

    const goal = await getSavingsGoalById(action.goalId);
    if (!goal) {
      await ctx.reply('Target tabungan tidak ditemukan.');
      return;
    }

    let newAmount = goal.current_amount;
    
    if (action.type === 'deposit') {
      newAmount += amount;
      await addSavingsAmount(goal.id, amount);
      await ctx.reply(`Yeay! Tabungan *${goal.name}* nambah ${formatCurrency(amount)}! 🥳`, { parse_mode: 'Markdown' });
    } else {
      if (amount > goal.current_amount) {
        await ctx.reply(`Waduh, saldo tabungan cuma ${formatCurrency(goal.current_amount)}. Ga cukup buat ditarik ${formatCurrency(amount)}. 🥲`);
        return;
      }
      newAmount -= amount;
      await addSavingsAmount(goal.id, -amount);
      await ctx.reply(`Oke, berhasil tarik ${formatCurrency(amount)} dari *${goal.name}*. Jangan lupa dibalikin ya (kalau minjem)! 🤭`, { parse_mode: 'Markdown' });
    }

    // Check for completion status update
    // If it's NOW completed
    if (newAmount >= goal.target_amount && !goal.is_completed) {
      await markSavingsCompleted(goal.id, true);
      await ctx.reply(`🎉 SELAMAT! Target *${goal.name}* tercapai! Keren banget lo! 🏆`, { parse_mode: 'Markdown' });
    } 
    // If it WAS completed but now dropped below target
    else if (newAmount < goal.target_amount && goal.is_completed) {
       await markSavingsCompleted(goal.id, false);
    }

    ctx.session.step = null;
    ctx.session.pendingSavingsAction = null;
    
    await showSavingsOverview(ctx);
    return;
  }

  await next();
});
