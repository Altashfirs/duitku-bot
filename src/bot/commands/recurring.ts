import { Composer, InlineKeyboard } from 'grammy';
import { eq } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { createRecurringTransaction, getRecurringTransactionsByUser, deleteRecurringTransaction } from '../../db/queries/recurring.js';
import { getWalletsByUser } from '../../db/queries/wallets.js';
import { getCategoriesByUser } from '../../db/queries/categories.js';
import { formatCurrency, parseAmount, formatDate } from '../../utils/format.js';

export const recurringCommand = new Composer<MyContext>();

// Helper to calculate next run date for display
function getNextRunLabel(nextRun: string): string {
    const date = new Date(nextRun);
    const now = new Date();
    // Reset time components for accurate day diff
    const d1 = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const d2 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    const diffTime = d1.getTime() - d2.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) return 'Seharusnya sudah jalan';
    if (diffDays === 0) return 'Hari ini';
    if (diffDays === 1) return 'Besok';
    return formatDate(date);
}

// Show list of recurring transactions
export async function showRecurringOverview(ctx: MyContext) {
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

    const recurringList = await getRecurringTransactionsByUser(user.id);
    
    let message = `🔄 *Transaksi Rutin*\n\n`;

    if (recurringList.length === 0) {
        message += 'Belum ada transaksi rutin. Santai, idup emang kadang ga pasti. 🍵\n\nMau bikin pengingat tagihan atau gajian? Klik di bawah 👇';
    } else {
        const wallets = await getWalletsByUser(user.id);
        const walletMap = new Map(wallets.map(w => [w.id, w.name]));
        
        const categories = await getCategoriesByUser(user.id);
        const categoryMap = new Map(categories.map(c => [c.id, c.name]));

        for (const rec of recurringList) {
            const walletName = walletMap.get(rec.wallet_id) || 'Unknown Wallet';
            const categoryName = categoryMap.get(rec.category_id) || 'Unknown Category';
            const typeEmoji = rec.type === 'income' ? '💰' : '💸';
            const freqLabel = {
                'daily': 'Harian',
                'weekly': 'Mingguan',
                'monthly': 'Bulanan'
            }[rec.frequency] || rec.frequency;

            message += `${typeEmoji} *${rec.description}*\n`;
            message += `   ${formatCurrency(rec.amount)} • ${freqLabel}\n`;
            message += `   📂 ${categoryName} • 💳 ${walletName}\n`;
            message += `   🔜 ${getNextRunLabel(rec.next_run)}\n`;
            message += `   🗑️ /hapus_rutin_${rec.id}\n\n`;
        }
    }

    const keyboard = new InlineKeyboard()
        .text('➕ Tambah Rutin', 'recurring_add')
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

// /rutin command
recurringCommand.command('rutin', async (ctx) => {
    ctx.session.lastCommand = 'rutin';
    ctx.session.step = null;
    await showRecurringOverview(ctx);
});

// Step 1: Add -> Ask Type
recurringCommand.callbackQuery('recurring_add', async (ctx) => {
    ctx.session.step = 'recurring_add_type';
    ctx.session.pendingRecurring = {};
    
    const keyboard = new InlineKeyboard()
        .text('💰 Pemasukan', 'recurring_type_income')
        .text('💸 Pengeluaran', 'recurring_type_expense')
        .row()
        .text('❌ Batal', 'recurring_cancel');

    await ctx.answerCallbackQuery();
    await ctx.editMessageText('Mau bikin rutin Pemasukan atau Pengeluaran?', { reply_markup: keyboard });
});

// Step 2: Type Selected -> Ask Description
recurringCommand.callbackQuery(/^recurring_type_(.+)$/, async (ctx) => {
    const type = ctx.match[1] as 'income' | 'expense';
    
    if (!ctx.session.pendingRecurring) {
        ctx.session.pendingRecurring = {};
    }
    ctx.session.pendingRecurring.type = type;
    
    ctx.session.step = 'recurring_add_desc';
    await ctx.answerCallbackQuery();
    await ctx.reply('Oke, kasih nama buat transaksi rutin ini (contoh: Langganan Spotify, Gaji Bulanan):');
    try {
        await ctx.editMessageReplyMarkup({ reply_markup: undefined });
    } catch (e) {}
});

// Step 3 & 4: Handle Text Input (Description & Amount)
recurringCommand.on('message:text', async (ctx, next) => {
    if (ctx.session.step === 'recurring_add_desc') {
        const desc = ctx.message.text;
        if (!ctx.session.pendingRecurring) ctx.session.pendingRecurring = {};
        
        ctx.session.pendingRecurring.description = desc;
        ctx.session.step = 'recurring_add_amount';
        
        await ctx.reply(`Sip, *${desc}*. Sekarang berapa nominalnya? (contoh: 50rb)`, { parse_mode: 'Markdown' });
        
    } else if (ctx.session.step === 'recurring_add_amount') {
        const amount = parseAmount(ctx.message.text);
        if (amount <= 0) {
            await ctx.reply('Nominal ga valid. Coba lagi ya (contoh: 100rb):');
            return;
        }

        if (!ctx.session.pendingRecurring) {
             ctx.session.step = null;
             await ctx.reply('Sesi habis. Ulangi dari awal ya.');
             return;
        }

        ctx.session.pendingRecurring.amount = amount;
        
        const keyboard = new InlineKeyboard()
            .text('Harian', 'recurring_freq_daily')
            .text('Mingguan', 'recurring_freq_weekly')
            .text('Bulanan', 'recurring_freq_monthly');

        await ctx.reply('Seberapa sering transaksi ini terjadi?', { reply_markup: keyboard });
    } else {
        await next();
    }
});

// Step 5: Frequency Selected -> Ask Wallet
recurringCommand.callbackQuery(/^recurring_freq_(.+)$/, async (ctx) => {
    const freq = ctx.match[1] || 'monthly';
    if (!ctx.session.pendingRecurring) {
        await ctx.answerCallbackQuery('Sesi habis');
        return;
    }

    ctx.session.pendingRecurring.frequency = freq;
    
    const userId = ctx.from?.id;
    if (!userId) return;
    
    const user = await getDb().query.users.findFirst({
        where: eq(users.telegram_id, String(userId))
    });
    if (!user) return;

    const userWallets = await getWalletsByUser(user.id);
    const keyboard = new InlineKeyboard();
    let rowCount = 0;
    
    for (const w of userWallets) {
        keyboard.text(w.name, `recurring_wallet_${w.id}`);
        rowCount++;
        if (rowCount % 2 === 0) keyboard.row();
    }
    if (rowCount % 2 !== 0) keyboard.row();
    
    await ctx.answerCallbackQuery();
    await ctx.editMessageText('Pake wallet mana?', { reply_markup: keyboard });
});

// Step 6: Wallet Selected -> Ask Category
recurringCommand.callbackQuery(/^recurring_wallet_(\d+)$/, async (ctx) => {
    const walletId = parseInt(ctx.match[1] || '0');
    if (!ctx.session.pendingRecurring) {
        await ctx.answerCallbackQuery('Sesi habis');
        return;
    }

    ctx.session.pendingRecurring.walletId = walletId;
    
    const userId = ctx.from?.id;
    if (!userId) return;
    
    const user = await getDb().query.users.findFirst({
        where: eq(users.telegram_id, String(userId))
    });
    if (!user) return;

    // Filter categories by type
    const type = ctx.session.pendingRecurring.type || 'expense';
    const userCategories = await getCategoriesByUser(user.id, type);
    
    const keyboard = new InlineKeyboard();
    let rowCount = 0;
    
    for (const c of userCategories) {
        keyboard.text(c.name, `recurring_category_${c.id}`);
        rowCount++;
        if (rowCount % 2 === 0) keyboard.row();
    }
    if (rowCount % 2 !== 0) keyboard.row();

    await ctx.answerCallbackQuery();
    await ctx.editMessageText('Kategori apa?', { reply_markup: keyboard });
});

// Step 7: Category Selected -> Save
recurringCommand.callbackQuery(/^recurring_category_(\d+)$/, async (ctx) => {
    const categoryId = parseInt(ctx.match[1] || '0');
    const pending = ctx.session.pendingRecurring;
    
    if (!pending || !pending.description || !pending.amount || !pending.frequency || !pending.walletId || !pending.type) {
        await ctx.answerCallbackQuery('Data tidak lengkap');
        return;
    }

    const userId = ctx.from?.id;
    if (!userId) return;
    
    const user = await getDb().query.users.findFirst({
        where: eq(users.telegram_id, String(userId))
    });
    if (!user) return;

    // Calculate next run
    const now = new Date();
    const nextRun = new Date(now);
    
    // Default to +1 period for "Next Run"
    if (pending.frequency === 'daily') nextRun.setDate(nextRun.getDate() + 1);
    else if (pending.frequency === 'weekly') nextRun.setDate(nextRun.getDate() + 7);
    else if (pending.frequency === 'monthly') nextRun.setMonth(nextRun.getMonth() + 1);
    
    await createRecurringTransaction({
        user_id: user.id,
        wallet_id: pending.walletId,
        category_id: categoryId,
        type: pending.type,
        amount: pending.amount,
        description: pending.description,
        frequency: pending.frequency,
        next_run: nextRun.toISOString(),
        is_active: 1
    });

    ctx.session.pendingRecurring = null;
    ctx.session.step = null;
    
    await ctx.answerCallbackQuery('Rutin berhasil disimpan! ✅');
    
    const freqLabel = {
        'daily': 'Harian',
        'weekly': 'Mingguan',
        'monthly': 'Bulanan'
    }[pending.frequency] || pending.frequency;

    await ctx.editMessageText(
        `✅ *Transaksi Rutin Berhasil Disimpan!*\n\n` +
        `📝 ${pending.description}\n` +
        `💰 ${formatCurrency(pending.amount)}\n` +
        `🔄 ${freqLabel}\n\n` +
        `Akan otomatis dicatat mulai ${formatDate(nextRun)}.`, 
        { parse_mode: 'Markdown' }
    );
    
    // Wait a bit then show overview
    setTimeout(async () => {
        try {
            await showRecurringOverview(ctx);
        } catch(e) {}
    }, 2000);
});

// Cancel
recurringCommand.callbackQuery('recurring_cancel', async (ctx) => {
    ctx.session.pendingRecurring = null;
    ctx.session.step = null;
    await ctx.answerCallbackQuery('Dibatalkan');
    await ctx.editMessageText('Operasi dibatalkan ❌');
});

// Delete flow
recurringCommand.hears(/^\/hapus_rutin_(\d+)$/, async (ctx) => {
    const id = parseInt(ctx.match[1] || '0');
    await ctx.reply(`Yakin mau hapus transaksi rutin ini?`, {
        reply_markup: new InlineKeyboard()
            .text('✅ Ya, Hapus', `recurring_confirm_delete_${id}`)
            .text('❌ Batal', 'recurring_cancel')
    });
});

recurringCommand.callbackQuery(/^recurring_confirm_delete_(\d+)$/, async (ctx) => {
    const id = parseInt(ctx.match[1] || '0');
    await deleteRecurringTransaction(id);
    await ctx.answerCallbackQuery('Berhasil dihapus');
    await ctx.editMessageText('Transaksi rutin berhasil dihapus ✅');
});