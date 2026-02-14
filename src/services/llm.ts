import Groq from 'groq-sdk';
import type { ParsedTransaction, TransactionType } from '../types/index.js';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

export async function parseTransaction(
  text: string,
  walletNames: string[],
  categoryNames: { name: string; type: string }[]
): Promise<ParsedTransaction | null> {
  const walletList = walletNames.join(', ');
  const categoryList = categoryNames.map((c) => `${c.name} (${c.type})`).join(', ');

  const systemPrompt = `You are a financial transaction parser for Indonesian users.
Parse the user's message into a JSON object with these fields:
- amount: number (in Rupiah, e.g., "35k" = 35000, "1.5jt" = 1500000)
- description: string (cleaned up description of the transaction)
- walletName: string | null (match from available wallets, case-insensitive)
- categoryName: string | null (match from available categories)
- type: "income" | "expense"

Available wallets: [${walletList}]
Available categories: [${categoryList}]

Rules:
- Default to "expense" unless the message clearly indicates income
- Income keywords: gaji, salary, terima, dapat, bonus, freelance, investasi, hadiah
- If no wallet specified, set walletName to null
- If no category match, set categoryName to null but try your best to match
- Parse amounts: k/rb = ribu (×1000), jt/juta = ×1000000
- Respond with ONLY a JSON object, no markdown backticks`;

  // Try up to 2 times (initial + 1 retry)
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const completion = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: text },
        ],
        model: 'llama-3.3-70b-versatile',
        temperature: 0.1,
        max_tokens: 256,
        response_format: { type: 'json_object' },
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) throw new Error('Empty response content');

      const parsed = JSON.parse(content);

      // Basic validation
      if (
        typeof parsed.amount !== 'number' ||
        typeof parsed.description !== 'string' ||
        !['income', 'expense'].includes(parsed.type)
      ) {
        throw new Error('Invalid response structure');
      }

      return {
        amount: parsed.amount,
        description: parsed.description,
        walletName: parsed.walletName || undefined,
        categoryName: parsed.categoryName || undefined,
        type: parsed.type as TransactionType,
      };
    } catch (error: unknown) {
      const isRateLimit = error instanceof Error && 'status' in error && (error as any).status === 429;
      const errorType = isRateLimit ? 'RATE_LIMIT' : 'GENERAL';
      console.error(`LLM attempt ${attempt} failed [${errorType}]:`, error instanceof Error ? error.message : error);

      if (attempt < 2) {
        // Wait before retry — longer for rate limits
        const delay = isRateLimit ? 3000 : 1000;
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  return null;
}
