// ============================================================
// DuitKu Bot — Currency & Number Formatting Utilities
// ============================================================

/**
 * Format a number as Indonesian Rupiah.
 * Example: 35000 -> "Rp35.000"
 */
export function formatCurrency(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('id-ID');
  const sign = amount < 0 ? '-' : '';
  return `${sign}Rp${formatted}`;
}

/**
 * Parse various Indonesian number formats into a number.
 * Supports: "35k", "35rb", "35.000", "35000", "1.5jt", "1500000"
 */
export function parseAmount(input: string): number {
  let cleaned = input.trim().toLowerCase();

  // Remove "rp" prefix if present
  cleaned = cleaned.replace(/^rp\s*/i, '');

  // Remove thousand separators (dots) but keep decimal commas
  // "35.000" -> "35000", but "1.5jt" should stay "1.5jt"
  // Strategy: if ends with multiplier suffix, handle separately
  const multipliers: Record<string, number> = {
    k: 1_000,
    rb: 1_000,
    ribu: 1_000,
    jt: 1_000_000,
    juta: 1_000_000,
    m: 1_000_000,
  };

  for (const [suffix, multiplier] of Object.entries(multipliers)) {
    if (cleaned.endsWith(suffix)) {
      const numPart = cleaned.slice(0, -suffix.length).replace(/,/g, '.');
      const parsed = parseFloat(numPart);
      if (!isNaN(parsed)) {
        return Math.round(parsed * multiplier);
      }
    }
  }

  // Remove dots used as thousand separators: "35.000" -> "35000"
  // Heuristic: if there are dots and the last group after dot is 3 digits, treat as thousand sep
  const dotParts = cleaned.split('.');
  if (dotParts.length > 1) {
    const lastPart = dotParts[dotParts.length - 1];
    if (lastPart !== undefined && lastPart.length === 3) {
      // Thousand separators
      cleaned = dotParts.join('');
    }
    // Otherwise it might be a decimal like "1.5" — leave as is
  }

  // Replace comma decimal separator
  cleaned = cleaned.replace(/,/g, '.');

  const result = parseFloat(cleaned);
  if (isNaN(result)) {
    return 0;
  }

  return Math.round(result);
}

/**
 * Format a Date to a human-readable Indonesian date string.
 * Example: "13 Feb 2026"
 */
export function formatDate(date: Date): string {
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  const day = date.getDate();
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Format a number with + or - prefix and currency.
 * Example: 35000, 'income' -> "+Rp35.000"
 */
export function formatSignedCurrency(amount: number, type: 'income' | 'expense'): string {
  const prefix = type === 'income' ? '+' : '-';
  return `${prefix}${formatCurrency(Math.abs(amount))}`;
}
