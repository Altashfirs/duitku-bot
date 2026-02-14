import { Composer } from 'grammy';
import type { MyContext } from '../index.js';
import { mainMenuKeyboard } from '../keyboards/index.js';

export const startCommand = new Composer<MyContext>();

startCommand.command('start', async (ctx) => {
  await ctx.reply(
    `🎉 Halo! Selamat datang di DuitKu Bot!

Gue bisa bantu lo catat pengeluaran & pemasukan dengan gampang. Tinggal ketik aja kayak ngobrol biasa!

Contoh:
• "makan siang 35k gopay"
• "gaji 5jt bca"
• "grab 25rb ovo"

Atau pake command:
/wallet - Manage dompet
/kategori - Manage kategori
/laporan - Lihat laporan
/riwayat - Riwayat transaksi
/budget - Atur budget
/tabungan - Target tabungan
/rutin - Transaksi rutin
/transfer - Transfer antar dompet

Langsung aja ketik transaksi lo! 💰`,
    { reply_markup: mainMenuKeyboard() }
  );
});
