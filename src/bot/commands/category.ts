import { Composer } from 'grammy';
import { eq } from 'drizzle-orm';
import type { MyContext } from '../index.js';
import { seedDefaults, getDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { getCategoriesByUser, createCategory, updateCategory, deleteCategory, getCategoryById } from '../../db/queries/categories.js';
import { categoryListKeyboard, categoryTypeKeyboard } from '../keyboards/index.js';

export const categoryCommand = new Composer<MyContext>();

// Helper to show category list
async function showCategoryList(ctx: MyContext) {
  const userId = ctx.from?.id;
  if (!userId) return;
  await seedDefaults(String(userId));
  const user = await getDb().query.users.findFirst({
    where: eq(users.telegram_id, String(userId))
  });
  if (!user) { await ctx.reply('User not found'); return; }
  const categories = await getCategoriesByUser(user.id);
  await ctx.reply('📁 *Daftar Kategori*\n\nPilih kategori untuk edit atau hapus:', {
    reply_markup: categoryListKeyboard(categories),
    parse_mode: 'Markdown'
  });
}

categoryCommand.command('kategori', async (ctx) => {
  ctx.session.lastCommand = 'kategori';
  ctx.session.step = null;
  await showCategoryList(ctx);
});

// Handle text input for category name (add/edit)
categoryCommand.on('message:text', async (ctx, next) => {
  const step = ctx.session.step;
  
  if (step === 'category_add_name') {
    const name = ctx.message.text;
    const catType = ctx.session.pendingCategoryType;
    if (!catType) {
      ctx.session.step = null;
      return ctx.reply('Sesi kadaluarsa. Ulangi proses tambah kategori.');
    }
    const userId = ctx.from?.id;
    if (!userId) return;
    const user = await getDb().query.users.findFirst({
      where: eq(users.telegram_id, String(userId))
    });
    if (!user) return;
    await createCategory({ user_id: user.id, name, type: catType, is_active: 1 });
    ctx.session.step = null;
    ctx.session.pendingCategoryType = null;
    await ctx.reply(`Kategori *${name}* berhasil ditambah! 🎉`, { parse_mode: 'Markdown' });
    await showCategoryList(ctx);
    
  } else if (step === 'category_edit_name') {
    const name = ctx.message.text;
    const catId = ctx.session.editingCategoryId;
    if (!catId) {
      ctx.session.step = null;
      return ctx.reply('Sesi kadaluarsa. Ulangi proses edit kategori.');
    }
    await updateCategory(catId, { name });
    ctx.session.step = null;
    ctx.session.editingCategoryId = null;
    await ctx.reply(`Nama kategori berhasil diubah jadi *${name}*! ✅`, { parse_mode: 'Markdown' });
    await showCategoryList(ctx);
    
  } else {
    await next();
  }
});
