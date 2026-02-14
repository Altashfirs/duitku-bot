// ============================================================
// DuitKu Bot — Date Utilities
// ============================================================

/**
 * Get the start of day (00:00:00.000) for a given date.
 */
export function getStartOfDay(date: Date = new Date()): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Get the end of day (23:59:59.999) for a given date.
 */
export function getEndOfDay(date: Date = new Date()): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

/**
 * Get the first day of the month (00:00:00.000) for a given date.
 */
export function getStartOfMonth(date: Date = new Date()): Date {
  const d = new Date(date);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Get the last moment of the month (23:59:59.999) for a given date.
 */
export function getEndOfMonth(date: Date = new Date()): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + 1, 0); // Last day of current month
  d.setHours(23, 59, 59, 999);
  return d;
}

/**
 * Get the current month and year.
 */
export function getCurrentMonthYear(): { month: number; year: number } {
  const now = new Date();
  return {
    month: now.getMonth() + 1, // 1-indexed
    year: now.getFullYear(),
  };
}

/**
 * Get the start of week (Monday) for a given date.
 */
export function getStartOfWeek(date: Date = new Date()): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Format a date as ISO date string (YYYY-MM-DD).
 */
export function toISODateString(date: Date = new Date()): string {
  return date.toISOString().split('T')[0]!;
}
