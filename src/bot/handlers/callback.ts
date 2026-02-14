import { Composer } from 'grammy';
import { eq } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users, transfers } from '../../db/schema.js';
import { createTransaction, getTransactionById, deleteTransaction, updateTransaction } from '../../db/queries/transactions.js';
import { updateWalletBalance, getWalletsByUser, getWalletById, deleteWallet, updateWallet } from '../../db/queries/wallets.js';
import { getCategoriesByUser, getCategoryById, deleteCategory } from '../../db/queries/categories.js';
import { getBudgetByCategory } from '../../db/queries/budgets.js';
import { getTransactionSum } from '../../db/queries/transactions.js';
import { formatCurrency } from '../../utils/format.js';
import { walletListKeyboard, walletTypeKeyboard, transferWalletKeyboard, confirmTransferKeyboard, categoryListKeyboard, categoryTypeKeyboard } from '../keyboards/index.js';
import { showTransactionHistory } from '../commands/history.js';
import { showReportMenu, showDailyReport, showMonthlyReport, showComparisonReport } from '../commands/report.js';
import { showBudgetOverview } from '../commands/budget.js';
import { showRecurringOverview } from '../commands/recurring.js';
import { showSavingsOverview } from '../commands/savings.js';
import { syncTransactionToSheet, isSheetsSyncEnabled } from '../../services/sheets.js';

export const callbackHandler = new Composer<MyContext>();

callbackHandler.on('callback_query:data', async (ctx) => {
  const data = ctx.callbackQuery.data;

  try {
    if (data.startsWith('confirm_')) {
      const action = data.split('_')[1];

      if (action === 'yes') {
        const pending = ctx.session.pendingTransaction;
        if (!pending) {
          await ctx.answerCallbackQuery('Tidak ada transaksi yang pending');
          await ctx.editMessageText('Transaksi kadaluarsa atau sudah diproses ❌');
          return;
        }

        const userId = ctx.from?.id;
        if (!userId) {
          await ctx.answerCallbackQuery('User ID not found');
          return;
        }

        // Ensure user exists
        await seedDefaults(String(userId));
        
        const user = await getDb().query.users.findFirst({
          where: eq(users.telegram_id, String(userId)),
        });

        if (!user) {
          await ctx.answerCallbackQuery('User not found');
          return;
        }

        // Find wallet
        const userWallets = await getWalletsByUser(user.id);
        let wallet = userWallets.find(w => w.name.toLowerCase() === pending.walletName?.toLowerCase());
        
        if (!wallet) {
          wallet = userWallets[0];
        }

        if (!wallet) {
           await ctx.answerCallbackQuery('Tidak ada wallet yang tersedia');
           return;
        }

        // Find category
        const userCategories = await getCategoriesByUser(user.id, pending.type);
        let category = userCategories.find(c => c.name.toLowerCase() === pending.categoryName?.toLowerCase());

        if (!category) {
          const lainnya = userCategories.find(c => c.name.toLowerCase() === 'lainnya');
          category = lainnya || userCategories[0];
        }

        if (!category) {
           await ctx.answerCallbackQuery('Tidak ada kategori yang tersedia');
           return;
        }

        // Create transaction
        await createTransaction({
          user_id: user.id,
          wallet_id: wallet.id,
          category_id: category.id,
          type: pending.type,
          amount: pending.amount,
          description: pending.description,
          date: new Date().toISOString(),
        });

        // Update wallet balance
        const balanceChange = pending.type === 'income' ? pending.amount : -pending.amount;
        await updateWalletBalance(wallet.id, balanceChange);

        // Check budget if expense
        if (pending.type === 'expense') {
          const now = new Date();
          const month = now.getMonth() + 1;
          const year = now.getFullYear();
          
          const budget = await getBudgetByCategory(category.id, month, year);
          if (budget) {
            const startDate = new Date(year, month - 1, 1).toISOString().split('T')[0];
            const endDate = new Date(year, month, 0).toISOString().split('T')[0];
            
            const totalSpent = await getTransactionSum(user.id, {
              categoryId: category.id,
              startDate,
              endDate,
              type: 'expense'
            });

            // Calculate percentage including the current transaction
            // Note: createTransaction puts it in DB, and getTransactionSum reads from DB.
            // So totalSpent should already include the new transaction if getTransactionSum queries fresh data.
            // Drizzle usually commits immediately unless in transaction block.
            // Assuming it's committed.

            const percentage = (totalSpent / budget.amount) * 100;
            
            if (percentage >= 100) {
              await ctx.reply(`Wah, budget *${category.name}* udah over! Lo udah habis ${formatCurrency(totalSpent)} dari ${formatCurrency(budget.amount)} 💀`, { parse_mode: 'Markdown' });
            } else if (percentage >= 80) {
              await ctx.reply(`Hati-hati bro, budget *${category.name}* lo udah ${Math.round(percentage)}%! 😬`, { parse_mode: 'Markdown' });
            }
          }
        }

        // Clear session
        ctx.session.pendingTransaction = null;

        // Reply success
        const typeEmoji = pending.type === 'income' ? '💰' : '💸';
        const typeText = pending.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
        
        await ctx.answerCallbackQuery('Transaksi berhasil disimpan! ✅');
        
        const message = `✅ Transaksi berhasil disimpan!

${typeEmoji} ${typeText}
📌 ${pending.description}
💰 ${formatCurrency(pending.amount)}
📁 ${category.name}
💳 ${wallet.name}`;

        await ctx.editMessageText(message);

        // Sync to Google Sheets (non-blocking, fire-and-forget)
        if (isSheetsSyncEnabled()) {
          syncTransactionToSheet({
            date: new Date().toISOString(),
            type: pending.type,
            description: pending.description,
            amount: pending.amount,
            categoryName: category.name,
            walletName: wallet.name,
          }).catch(err => console.error('Sheets sync error:', err));
        }

      } else if (action === 'edit') {
        ctx.session.pendingTransaction = null;
        await ctx.answerCallbackQuery();
        await ctx.reply('Oke, ketik ulang transaksi lo ya! ✏️');
        await ctx.editMessageReplyMarkup({ reply_markup: undefined });
      } else if (action === 'cancel') {
        ctx.session.pendingTransaction = null;
        await ctx.answerCallbackQuery('Dibatalkan');
        await ctx.editMessageText('Transaksi dibatalkan ❌');
      }

    } else if (data.startsWith('wallet_')) {
      const parts = data.split('_');
      const action = parts[1];

      if (action === 'add') {
        ctx.session.step = 'wallet_add_name';
        ctx.session.pendingWallet = { type: undefined };
        await ctx.answerCallbackQuery();
        await ctx.reply('Oke, pilih tipe wallet yang mau ditambah:', {
           reply_markup: walletTypeKeyboard()
        });
      } else if (action === 'type') {
        const type = parts[2];
        if (['bank', 'ewallet', 'cash'].includes(type || '')) {
           ctx.session.pendingWallet = { type: type as any };
           ctx.session.step = 'wallet_add_name';
           await ctx.answerCallbackQuery();
           await ctx.reply('Sip! Sekarang ketik nama wallet-nya ya (contoh: BCA, GoPay, Dompet Saku):');
           await ctx.editMessageReplyMarkup({ reply_markup: undefined });
        }
      } else if (action === 'view') {
        const id = parseInt(parts[2] || '0');
        const wallet = await getWalletById(id);
        if (wallet) {
           await ctx.answerCallbackQuery();
           await ctx.reply(`💳 *Detail Wallet*\n\nNama: ${wallet.name}\nTipe: ${wallet.type}\nSaldo: ${formatCurrency(wallet.balance)}\n\nKetik /wallet untuk kembali ke daftar.`, { parse_mode: 'Markdown' });
        } else {
           await ctx.answerCallbackQuery('Wallet tidak ditemukan');
        }
      } else if (action === 'edit') {
        const id = parseInt(parts[2] || '0');
        const wallet = await getWalletById(id);
        if (wallet) {
           ctx.session.pendingWallet = { id: wallet.id, name: wallet.name, type: wallet.type as any };
           ctx.session.step = 'wallet_edit_name';
           await ctx.answerCallbackQuery();
           await ctx.reply(`Oke, ketik nama baru untuk wallet *${wallet.name}*:`, { parse_mode: 'Markdown' });
        } else {
           await ctx.answerCallbackQuery('Wallet tidak ditemukan');
        }
      } else if (action === 'delete') {
         const id = parseInt(parts[2] || '0');
         const wallet = await getWalletById(id);
         if (wallet) {
            await ctx.answerCallbackQuery();
            await ctx.reply(`Yakin mau hapus wallet *${wallet.name}*? Saldonya ${formatCurrency(wallet.balance)} lho. 🤔`, {
               parse_mode: 'Markdown',
               reply_markup: {
                  inline_keyboard: [
                     [{ text: '✅ Ya, Hapus', callback_data: `wallet_confirm_delete_${id}` }],
                     [{ text: '❌ Batal', callback_data: 'wallet_cancel' }]
                  ]
               }
            });
         }
      } else if (action === 'confirm' && parts[2] === 'delete') {
         const walletId = parseInt(parts[3] || '0');
         await deleteWallet(walletId);
         await ctx.answerCallbackQuery('Wallet berhasil dihapus! 🗑️');
         await ctx.editMessageText('Wallet berhasil dihapus! ✅');
      } else if (action === 'cancel') {
         ctx.session.step = null;
         ctx.session.pendingWallet = null;
         await ctx.answerCallbackQuery('Dibatalkan');
         await ctx.editMessageText('Operasi dibatalkan ❌');
      }

    } else if (data.startsWith('transfer_')) {
      const parts = data.split('_');
      const action = parts[1];

      if (action === 'select') {
        const walletId = parseInt(parts[2] || '0');
        const wallet = await getWalletById(walletId);

        if (!wallet) {
          return ctx.answerCallbackQuery('Wallet tidak ditemukan');
        }

        const pending = ctx.session.pendingTransfer || {};

        if (!pending.fromWalletId) {
          // Source selected
          ctx.session.pendingTransfer = { fromWalletId: wallet.id };
          const wallets = await getWalletsByUser(wallet.user_id);
          await ctx.answerCallbackQuery();
          await ctx.editMessageText(
            `Asal: *${wallet.name}*\n\nSekarang pilih wallet TUJUAN (mau dikirim kemana):`, 
            {
               reply_markup: transferWalletKeyboard(wallets, wallet.id),
               parse_mode: 'Markdown'
            }
          );
        } else {
          // Destination selected
          if (ctx.session.pendingTransfer) {
            ctx.session.pendingTransfer.toWalletId = wallet.id;
          } else {
             // Should not happen based on logic, but for safety
             ctx.session.pendingTransfer = { toWalletId: wallet.id };
          }
          ctx.session.step = 'transfer_amount';
          await ctx.answerCallbackQuery();
          await ctx.editMessageText(
             `Asal: *${(await getWalletById(pending.fromWalletId))?.name}*\nTujuan: *${wallet.name}*\n\nOke, sekarang ketik JUMLAH duit yang mau dikirim (contoh: 50rb):`,
             { parse_mode: 'Markdown' }
          );
        }

      } else if (action === 'confirm') {
         const pending = ctx.session.pendingTransfer;
         if (!pending || !pending.fromWalletId || !pending.toWalletId || !pending.amount) {
            return ctx.answerCallbackQuery('Data transfer tidak lengkap');
         }

         const fromWallet = await getWalletById(pending.fromWalletId);
         const toWallet = await getWalletById(pending.toWalletId);

         if (!fromWallet || !toWallet) {
            return ctx.answerCallbackQuery('Wallet tidak ditemukan');
         }

         // Execute Transfer
         await updateWalletBalance(fromWallet.id, -pending.amount);
         await updateWalletBalance(toWallet.id, pending.amount);
         
         await getDb().insert(transfers).values({
             user_id: fromWallet.user_id,
             from_wallet_id: fromWallet.id,
             to_wallet_id: toWallet.id,
             amount: pending.amount,
             description: `Transfer dari ${fromWallet.name} ke ${toWallet.name}`,
             date: new Date().toISOString(),
         });

         ctx.session.pendingTransfer = null;
         ctx.session.step = null;
         
         await ctx.answerCallbackQuery('Transfer berhasil! 💸');
         await ctx.editMessageText(
            `✅ *Transfer Berhasil!*\n\n` +
            `💸 ${formatCurrency(pending.amount)}\n` +
            `📤 Dari: ${fromWallet.name}\n` +
            `📥 Ke: ${toWallet.name}`,
            { parse_mode: 'Markdown' }
         );

      } else if (action === 'cancel') {
         ctx.session.pendingTransfer = null;
         ctx.session.step = null;
         await ctx.answerCallbackQuery('Dibatalkan');
         await ctx.editMessageText('Transfer dibatalkan ❌');
      }

    } else if (data === 'noop') {
      await ctx.answerCallbackQuery();
    } else if (data.startsWith('category_')) {
      const parts = data.split('_');
      const action = parts[1];
      
      if (action === 'add') {
        await ctx.answerCallbackQuery();
        await ctx.reply('Pilih tipe kategori yang mau ditambah:', {
          reply_markup: categoryTypeKeyboard()
        });
      } else if (action === 'type') {
        const type = parts[2]; // 'expense' or 'income'
        if (type === 'expense' || type === 'income') {
          ctx.session.pendingCategoryType = type;
          ctx.session.step = 'category_add_name';
          await ctx.answerCallbackQuery();
          await ctx.reply('Oke, ketik nama kategori baru lo:');
          await ctx.editMessageReplyMarkup({ reply_markup: undefined });
        }
      } else if (action === 'edit') {
        const id = parseInt(parts[2] || '0');
        const cat = await getCategoryById(id);
        if (cat) {
          ctx.session.editingCategoryId = cat.id;
          ctx.session.step = 'category_edit_name';
          await ctx.answerCallbackQuery();
          await ctx.reply(`Ketik nama baru untuk kategori *${cat.name}*:`, { parse_mode: 'Markdown' });
        } else {
          await ctx.answerCallbackQuery('Kategori tidak ditemukan');
        }
      } else if (action === 'delete') {
        const id = parseInt(parts[2] || '0');
        const cat = await getCategoryById(id);
        if (cat) {
          await ctx.answerCallbackQuery();
          await ctx.reply(`Yakin mau hapus kategori *${cat.name}*? 🤔`, {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [{ text: '✅ Ya, Hapus', callback_data: `category_confirmdelete_${id}` }],
                [{ text: '❌ Batal', callback_data: 'category_cancel' }]
              ]
            }
          });
        }
      } else if (action === 'confirmdelete') {
        const catId = parseInt(parts[2] || '0');
        await deleteCategory(catId);
        await ctx.answerCallbackQuery('Kategori berhasil dihapus! 🗑️');
        await ctx.editMessageText('Kategori berhasil dihapus! ✅');
      } else if (action === 'cancel') {
        ctx.session.step = null;
        ctx.session.pendingCategoryType = null;
        ctx.session.editingCategoryId = null;
        await ctx.answerCallbackQuery('Dibatalkan');
        await ctx.editMessageText('Operasi dibatalkan ❌');
      }
    } else if (data.startsWith('history_')) {
      const parts = data.split('_');
      const action = parts[1];

      if (action === 'prev') {
        const page = ctx.session.currentPage || 0;
        await ctx.answerCallbackQuery();
        await showTransactionHistory(ctx, page - 1);
      } else if (action === 'next') {
        const page = ctx.session.currentPage || 0;
        await ctx.answerCallbackQuery();
        await showTransactionHistory(ctx, page + 1);
      } else if (action === 'page') {
        await ctx.answerCallbackQuery('Halaman ini bos');
      } else if (action === 'edit') {
        const trxId = parseInt(parts[2] || '0');
        const trx = await getTransactionById(trxId);
        if (trx) {
          ctx.session.editingTransactionId = trxId;
          ctx.session.step = 'history_edit';
          await ctx.answerCallbackQuery();
          await ctx.reply(`📝 Edit Transaksi #${trxId}\n\nKetik deskripsi dan jumlah baru (contoh: Makan siang 45rb):`);
        } else {
          await ctx.answerCallbackQuery('Transaksi tidak ditemukan');
        }
      } else if (action === 'delete') {
        const trxId = parseInt(parts[2] || '0');
        const trx = await getTransactionById(trxId);
        if (trx) {
          await ctx.answerCallbackQuery();
          await ctx.reply(`Yakin mau hapus transaksi ini?\n\n${trx.type === 'income' ? '💰' : '💸'} ${trx.description} — ${formatCurrency(trx.amount)}`, {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [{ text: '✅ Ya, Hapus', callback_data: `history_confirmdelete_${trxId}` }],
                [{ text: '❌ Batal', callback_data: 'history_cancel' }]
              ]
            }
          });
        }
      } else if (action === 'confirmdelete') {
        const trxId = parseInt(parts[2] || '0');
        const trx = await getTransactionById(trxId);
        if (trx) {
          // Revert balance
          if (trx.type === 'expense') {
            await updateWalletBalance(trx.wallet_id, trx.amount);
          } else {
            await updateWalletBalance(trx.wallet_id, -trx.amount);
          }
          await deleteTransaction(trxId);
          await ctx.answerCallbackQuery('Transaksi berhasil dihapus! 🗑️');
          await ctx.editMessageText('Transaksi berhasil dihapus! ✅');
        } else {
            await ctx.answerCallbackQuery('Transaksi tidak ditemukan');
        }
      } else if (action === 'cancel') {
        ctx.session.editingTransactionId = null;
        ctx.session.step = null;
        await ctx.answerCallbackQuery('Dibatalkan');
        try { await ctx.deleteMessage(); } catch (e) {}
      }
    } else if (data.startsWith('report_')) {
      const action = data.replace('report_', '');
      await ctx.answerCallbackQuery();
      
      if (action === 'daily') {
        await showDailyReport(ctx);
      } else if (action === 'monthly') {
        await showMonthlyReport(ctx);
      } else if (action === 'comparison') {
        await showComparisonReport(ctx);
      }

    } else if (data.startsWith('budget_')) {
      await ctx.answerCallbackQuery('Coming soon!');
    } else if (data.startsWith('menu_')) {
      if (data === 'menu_laporan') {
        await showReportMenu(ctx);
        await ctx.answerCallbackQuery();
      } else if (data === 'menu_wallet') {
        const userId = ctx.from?.id;
        if (userId) {
            await seedDefaults(String(userId));
            const user = await getDb().query.users.findFirst({
              where: eq(users.telegram_id, String(userId))
            });
            if (user) {
               const userWallets = await getWalletsByUser(user.id);
               const totalBalance = userWallets.reduce((sum, w) => sum + w.balance, 0);
               await ctx.reply(
                 `💰 *Daftar Wallet*\n\nTotal Saldo: ${formatCurrency(totalBalance)}\n\nPilih wallet untuk melihat detail atau edit:`,
                 { 
                   reply_markup: walletListKeyboard(userWallets),
                   parse_mode: 'Markdown' 
                 }
               );
               await ctx.answerCallbackQuery();
            }
        }
      } else if (data === 'menu_kategori') {
        const userId = ctx.from?.id;
        if (userId) {
          await seedDefaults(String(userId));
          const user = await getDb().query.users.findFirst({
            where: eq(users.telegram_id, String(userId))
          });
          if (user) {
            const categories = await getCategoriesByUser(user.id);
            await ctx.reply('📁 *Daftar Kategori*\n\nPilih kategori untuk edit atau hapus:', {
              reply_markup: categoryListKeyboard(categories),
              parse_mode: 'Markdown'
            });
            await ctx.answerCallbackQuery();
          }
        }
      } else if (data === 'menu_riwayat') {
        ctx.session.lastCommand = 'riwayat';
        ctx.session.step = null;
        ctx.session.currentPage = 0;
        await ctx.answerCallbackQuery();
        await showTransactionHistory(ctx, 0);
      } else if (data === 'menu_budget') {
        ctx.session.lastCommand = 'budget';
        ctx.session.step = null;
        await ctx.answerCallbackQuery();
        await showBudgetOverview(ctx);
      } else if (data === 'menu_tabungan') {
        ctx.session.lastCommand = 'tabungan';
        ctx.session.step = null;
        await ctx.answerCallbackQuery();
        await showSavingsOverview(ctx);
      } else if (data === 'menu_rutin') {
        ctx.session.lastCommand = 'rutin';
        ctx.session.step = null;
        await ctx.answerCallbackQuery();
        await showRecurringOverview(ctx);
      }
    } else {
      await ctx.answerCallbackQuery();
    }
  } catch (error) {
    console.error('Callback error:', error);
    try {
      await ctx.answerCallbackQuery('Terjadi kesalahan');
    } catch (_e) {
      // Already answered or expired, ignore
    }
  }
});
