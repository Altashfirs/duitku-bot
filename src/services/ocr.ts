import Groq from 'groq-sdk';

// ============================================================
// DuitKu Bot — OCR Receipt Reading Service
// Strategy: Groq Vision (primary) with fallback to regex parsing
// ============================================================

export interface ReceiptData {
  amount: number | null;
  storeName: string | null;
  rawText: string;
}

// =============================================================
// MAIN ENTRY POINT
// =============================================================

export async function extractReceiptData(imageBuffer: Buffer): Promise<ReceiptData> {
  // === Strategy: Groq Vision (Llama 4 Scout) ===
  const groqResult = await extractWithGroqVision(imageBuffer);
  
  if (groqResult && groqResult.amount) {
    console.log('[OCR] ✅ Groq Vision success! Amount:', groqResult.amount);
    return groqResult;
  }

  // Fallback: If Groq returned raw text but failed to extract amount
  if (groqResult && groqResult.rawText) {
    console.log('[OCR] Groq Vision found text but no amount. Trying regex fallback...');
    const amount = extractAmountFromText(groqResult.rawText);
    const storeName = extractStoreNameFromText(groqResult.rawText);
    
    if (amount) {
      console.log('[OCR] ✅ Regex fallback success! Amount:', amount);
      return { amount, storeName: storeName || groqResult.storeName, rawText: groqResult.rawText };
    }
  }

  console.log('[OCR] ❌ All OCR methods failed');
  return { amount: null, storeName: null, rawText: groqResult?.rawText || '' };
}

// =============================================================
// GROQ VISION (Primary — Free)
// =============================================================

async function extractWithGroqVision(imageBuffer: Buffer): Promise<ReceiptData | null> {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      console.log('[OCR] No GROQ_API_KEY configured');
      return null;
    }

    const groq = new Groq({ apiKey });
    const base64 = imageBuffer.toString('base64');

    console.log('[OCR] Sending image to Groq Vision (meta-llama/llama-4-scout-17b-16e-instruct)...');

    const completion = await groq.chat.completions.create({
      messages: [{
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Kamu adalah pembaca struk belanja Indonesia yang sangat akurat.

Analisis foto struk ini dan extract:
1. TOTAL yang harus dibayar (grand total / total akhir, BUKAN subtotal atau item individual)
2. Nama toko/merchant

PENTING:
- Angka di struk Indonesia pakai titik sebagai pemisah ribuan (contoh: 26.000 = dua puluh enam ribu)
- Jangan salah baca angka! Perhatikan setiap digit dengan teliti
- Cari label "TOTAL", "GRAND TOTAL", "BAYAR", "TUNAI", "JUMLAH" untuk menemukan total

Respond ONLY with a JSON object (no markdown, no explanation):
{"amount": 26000, "storeName": "Nama Toko", "rawText": "semua text yang terbaca dari struk"}`
          },
          {
            type: 'image_url',
            image_url: { url: `data:image/jpeg;base64,${base64}` }
          }
        ]
      }],
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      temperature: 0.1,
      max_completion_tokens: 1024,
      response_format: { type: 'json_object' },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      console.log('[OCR] Groq Vision returned empty response');
      return null;
    }

    console.log('[OCR] Groq Vision raw response:', content);

    // Try to parse JSON from response
    try {
      const parsed = JSON.parse(content);
      
      const amount = typeof parsed.amount === 'number' && parsed.amount > 0 ? parsed.amount : null;
      const storeName = typeof parsed.storeName === 'string' ? parsed.storeName : null;
      const rawText = typeof parsed.rawText === 'string' ? parsed.rawText : content;

      return { amount, storeName, rawText };
    } catch (e) {
      console.log('[OCR] Failed to parse JSON from Groq response:', e);
      // Fallback: treat content as rawText if JSON parse fails
      return { amount: null, storeName: null, rawText: content };
    }

  } catch (error) {
    console.error('[OCR] Groq Vision error:', error instanceof Error ? error.message : error);
    return null;
  }
}

// =============================================================
// TEXT PARSING HELPERS (Fallback)
// =============================================================

function parseOcrNumber(raw: string): number {
  let cleaned = raw.replace(/\s/g, '');
  cleaned = cleaned.replace(/\./g, '').replace(/,/g, '');
  const num = parseInt(cleaned, 10);
  return isNaN(num) ? 0 : num;
}

function extractAmountFromText(text: string): number | null {
  let maxAmount = 0;
  let match: RegExpExecArray | null;

  // Pass 1: Keyword-based
  const keywordPattern = /(?:grand\s*total|total|subtotal|jumlah|bayar|tunai|pembayaran)[\s:=]*(?:rp\.?\s*)?([0-9][0-9.,\s]*)/gi;
  while ((match = keywordPattern.exec(text)) !== null) {
    const raw = match[1];
    if (!raw) continue;
    const num = parseOcrNumber(raw);
    if (num > maxAmount) maxAmount = num;
  }

  // Pass 2: Rp/IDR prefixed
  const rpPattern = /(?:rp\.?\s*|idr\s*)([0-9][0-9.,\s]*)/gi;
  while ((match = rpPattern.exec(text)) !== null) {
    const raw = match[1];
    if (!raw) continue;
    const num = parseOcrNumber(raw);
    if (num > maxAmount) maxAmount = num;
  }

  // Pass 3: Formatted numbers (e.g. 26.000)
  const fmtPattern = /\b([0-9]{1,3}(?:[.,][0-9]{3})+)\b/g;
  while ((match = fmtPattern.exec(text)) !== null) {
    const raw = match[1];
    if (!raw) continue;
    const num = parseOcrNumber(raw);
    if (num >= 1000 && num > maxAmount) maxAmount = num;
  }

  return maxAmount > 0 ? maxAmount : null;
}

function extractStoreNameFromText(text: string): string | null {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 2);
  return lines[0] ?? null;
}
