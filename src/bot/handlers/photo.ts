import { Composer } from 'grammy';
import type { MyContext } from '../index.js';
import { extractReceiptData } from '../../services/ocr.js';
import { confirmTransactionKeyboard } from '../keyboards/index.js';
import { formatCurrency } from '../../utils/format.js';

// ============================================================
// DuitKu Bot — Photo Message Handler (OCR Receipt Reading)
// ============================================================

export const photoHandler = new Composer<MyContext>();

photoHandler.on('message:photo', async (ctx) => {
  const photos = ctx.msg.photo;
  // Get highest resolution photo (last element in array)
  const photo = photos[photos.length - 1];

  if (!photo) {
    await ctx.reply('Ga bisa baca foto ini 😅');
    return;
  }

  // Send processing message
  const waitMsg = await ctx.reply('Sebentar ya, gue baca struk nya... 📸');

  try {
    // Download the photo file from Telegram
    const file = await ctx.api.getFile(photo.file_id);
    const fileUrl = `https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${file.file_path}`;
    const response = await fetch(fileUrl);
    const buffer = Buffer.from(await response.arrayBuffer());

    // Run OCR
    const result = await extractReceiptData(buffer);

    // Delete processing message
    try {
      await ctx.api.deleteMessage(ctx.chat.id, waitMsg.message_id);
    } catch (_e) {
      // Ignore delete errors
    }

    if (result.amount) {
      // Amount found — show confirmation
      const description = result.storeName || 'Pembelian (dari struk)';

      // Store in session for confirmation flow
      ctx.session.pendingTransaction = {
        amount: result.amount,
        description,
        type: 'expense',
      };

      // Build confirmation message (same pattern as text.ts)
      const escapeMarkdown = (text: string) => text.replace(/[_*`[\]]/g, '\\$&');
      const cleanDesc = escapeMarkdown(description);
      const amountFormatted = formatCurrency(result.amount);

      // Show OCR raw text snippet for debugging
      const ocrSnippet = escapeMarkdown(result.rawText.slice(0, 200).replace(/\n/g, ' '));
      
      const message = `📝 *Konfirmasi Transaksi (dari Struk)*

💸 Pengeluaran
📌 ${cleanDesc}
💰 ${amountFormatted}
📁 Belum ditentukan
💳 Belum ditentukan

🔍 _OCR text: ${ocrSnippet}_

Simpan transaksi ini?`;

      await ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: confirmTransactionKeyboard(),
      });
    } else {
      // Amount not found — show raw text and ask to type manually
      const snippet = result.rawText.slice(0, 500);
      await ctx.reply(
        `Hmm, gue ga bisa baca total dari struk ini 🤔\nCoba ketik manual aja ya.\n\nText yang kebaca:\n${snippet || '(tidak ada text yang terbaca)'}`
      );
    }
  } catch (error) {
    console.error('Photo handler error:', error);

    // Clean up processing message on error
    try {
      await ctx.api.deleteMessage(ctx.chat.id, waitMsg.message_id);
    } catch (_e) {
      // Ignore
    }

    await ctx.reply('Waduh, ada error waktu baca struk 😅 Coba lagi ya!');
  }
});
