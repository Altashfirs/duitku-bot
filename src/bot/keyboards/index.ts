import { InlineKeyboard } from 'grammy';
import type { Wallet, Category } from '../../db/schema.js';
import { formatCurrency } from '../../utils/format.js';

export function mainMenuKeyboard() {
  return new InlineKeyboard()
    .text('📊 Laporan', 'menu_laporan').text('💰 Wallet', 'menu_wallet').row()
    .text('📁 Kategori', 'menu_kategori').text('📋 Riwayat', 'menu_riwayat').row()
    .text('💵 Budget', 'menu_budget').text('🎯 Tabungan', 'menu_tabungan').row()
    .text('🔄 Rutin', 'menu_rutin');
}

export function confirmTransactionKeyboard() {
  return new InlineKeyboard()
    .text('✅ Ya', 'confirm_yes').text('✏️ Edit', 'confirm_edit').text('❌ Batal', 'confirm_cancel');
}

export function walletListKeyboard(wallets: Wallet[]) {
  const keyboard = new InlineKeyboard();
  
  for (const wallet of wallets) {
    // Row 1: Wallet Info
    keyboard.text(`${wallet.name} (${formatCurrency(wallet.balance)})`, `wallet_view_${wallet.id}`).row();
    // Row 2: Actions
    keyboard.text('✏️ Edit', `wallet_edit_${wallet.id}`).text('🗑️ Hapus', `wallet_delete_${wallet.id}`).row();
  }
  
  keyboard.text('➕ Tambah Wallet', 'wallet_add');
  return keyboard;
}

export function walletTypeKeyboard() {
  return new InlineKeyboard()
    .text('🏦 Bank', 'wallet_type_bank').text('📱 E-Wallet', 'wallet_type_ewallet').text('💵 Cash', 'wallet_type_cash').row()
    .text('❌ Batal', 'wallet_cancel');
}

export function transferWalletKeyboard(wallets: Wallet[], excludeId?: number) {
  const keyboard = new InlineKeyboard();
  const filtered = excludeId ? wallets.filter(w => w.id !== excludeId) : wallets;
  
  for (const wallet of filtered) {
    keyboard.text(`${wallet.name} (${formatCurrency(wallet.balance)})`, `transfer_select_${wallet.id}`).row();
  }
  
  keyboard.text('❌ Batal', 'transfer_cancel');
  return keyboard;
}

export function confirmTransferKeyboard() {
  return new InlineKeyboard()
    .text('✅ Kirim', 'transfer_confirm').text('❌ Batal', 'transfer_cancel');
}

export function paginationKeyboard(currentPage: number, totalPages: number, prefix: string) {
  const keyboard = new InlineKeyboard();
  if (currentPage > 0) {
    keyboard.text('⬅️ Prev', `${prefix}_prev`);
  }
  keyboard.text(`Page ${currentPage + 1}/${totalPages}`, `${prefix}_page`);
  if (currentPage < totalPages - 1) {
    keyboard.text('➡️ Next', `${prefix}_next`);
  }
  return keyboard;
}

export function yesNoKeyboard(prefix: string) {
  return new InlineKeyboard()
    .text('Ya', `${prefix}_yes`).text('Tidak', `${prefix}_no`);
}

export function backKeyboard(callbackData: string) {
  return new InlineKeyboard().text('🔙 Kembali', callbackData);
}

export function categoryListKeyboard(categories: Category[]) {
  const keyboard = new InlineKeyboard();
  
  // Group by type
  const expenses = categories.filter(c => c.type === 'expense');
  const incomes = categories.filter(c => c.type === 'income');

  // Expenses first
  if (expenses.length > 0) {
    keyboard.text('📉 --- Pengeluaran --- 📉', 'noop').row();
    for (const cat of expenses) {
      keyboard.text(cat.name, 'noop')
        .text('✏️', `category_edit_${cat.id}`)
        .text('🗑️', `category_delete_${cat.id}`).row();
    }
  }

  // Incomes next
  if (incomes.length > 0) {
    keyboard.text('📈 --- Pemasukan --- 📈', 'noop').row();
    for (const cat of incomes) {
      keyboard.text(cat.name, 'noop')
        .text('✏️', `category_edit_${cat.id}`)
        .text('🗑️', `category_delete_${cat.id}`).row();
    }
  }

  keyboard.text('➕ Tambah Kategori', 'category_add');
  return keyboard;
}

export function categoryTypeKeyboard() {
  return new InlineKeyboard()
    .text('💸 Pengeluaran', 'category_type_expense').text('💰 Pemasukan', 'category_type_income').row()
    .text('❌ Batal', 'category_cancel');
}
