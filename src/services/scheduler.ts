import cron from 'node-cron';
import { getDueRecurringTransactions, updateNextRun } from '../db/queries/recurring.js';
import { createTransaction } from '../db/queries/transactions.js';
import { updateWalletBalance, getWalletById } from '../db/queries/wallets.js';
import { getCategoryById } from '../db/queries/categories.js';
import { syncTransactionToSheet, isSheetsSyncEnabled } from './sheets.js';

export function startScheduler() {
  console.log('⏰ Scheduler started');
  // Run every 5 minutes
  cron.schedule('*/5 * * * *', async () => {
    try {
      const now = new Date();
      // Get transactions due on or before now
      const due = await getDueRecurringTransactions(now.toISOString());
      
      if (due.length > 0) {
        console.log(`🔄 Processing ${due.length} recurring transactions...`);
      }

      for (const rec of due) {
        // Create transaction
        await createTransaction({
          user_id: rec.user_id,
          wallet_id: rec.wallet_id,
          category_id: rec.category_id,
          type: rec.type,
          amount: rec.amount,
          description: rec.description || 'Transaksi rutin',
          date: new Date().toISOString(), // Use current time for the actual transaction log
        });

        // Update wallet balance
        const balanceChange = rec.type === 'income' ? rec.amount : -rec.amount;
        await updateWalletBalance(rec.wallet_id, balanceChange);

        // Sync to Google Sheets
        if (isSheetsSyncEnabled()) {
          // Fetch names for sheets
          const wallet = await getWalletById(rec.wallet_id);
          const category = await getCategoryById(rec.category_id);
          
          if (wallet && category) {
             syncTransactionToSheet({
               date: new Date().toISOString(),
               type: rec.type,
               description: rec.description || 'Recurring transaction',
               amount: rec.amount,
               categoryName: category.name,
               walletName: wallet.name,
             }).catch(err => console.error('Sheets sync error:', err));
          }
        }

        // Calculate next run
        // We calculate from the PREVIOUS scheduled run to maintain cadence/drift
        // e.g. if due on 1st, and runs on 2nd, next should be on 8th (weekly), not 9th.
        const prevRun = new Date(rec.next_run);
        const nextRun = calculateNextRun(rec.frequency, prevRun);
        
        // Safety check: if nextRun is still in the past (e.g. massive downtime),
        // the next loop will catch it.
        
        await updateNextRun(rec.id, nextRun.toISOString());
        console.log(`✅ Processed recurring #${rec.id}: ${rec.description} (Next: ${nextRun.toISOString()})`);
      }
    } catch (error) {
      console.error('Scheduler error:', error);
    }
  });
}

function calculateNextRun(frequency: string, fromDate: Date): Date {
  const next = new Date(fromDate);
  if (frequency === 'daily') next.setDate(next.getDate() + 1);
  else if (frequency === 'weekly') next.setDate(next.getDate() + 7);
  else if (frequency === 'monthly') next.setMonth(next.getMonth() + 1);
  return next;
}
