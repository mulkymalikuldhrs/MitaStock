/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

function resolveDefaultTimeZone(explicitTimeZone?: string): string | undefined {
  if (explicitTimeZone && explicitTimeZone.trim()) {
    return explicitTimeZone.trim();
  }
  if (typeof Intl !== 'undefined') {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Mengembalikan string tanggal lokal 'YYYY-MM-DD' tanpa bug pergeseran UTC tengah malam.
 */
export function getLocalDateKey(input: Date | string = new Date(), timeZone?: string): string {
  const dateObj = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dateObj.getTime())) {
    if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
      return input.slice(0, 10);
    }
    return getLocalDateKey(new Date(), timeZone);
  }

  // If caller passed a date-only string like '2026-11-18', keep it directly in local calendar terms
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }

  const tz = resolveDefaultTimeZone(timeZone);
  if (typeof Intl !== 'undefined') {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        ...(tz ? { timeZone: tz } : {}),
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(dateObj);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const d = parts.find((p) => p.type === 'day')?.value;
      if (y && m && d) {
        return `${y}-${m}-${d}`;
      }
    } catch {
      // fall back to local Date getters
    }
  }

  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Mengembalikan key bulan lokal 'YYYY-MM' dari Date atau timestamp ISO.
 */
export function getLocalYearMonthKey(input: Date | string = new Date(), timeZone?: string): string {
  return getLocalDateKey(input, timeZone).slice(0, 7);
}

/**
 * Mengecek apakah dua tanggal jatuh di hari kalender lokal yang sama.
 */
export function isSameLocalDate(a: Date | string, b: Date | string = new Date(), timeZone?: string): boolean {
  return getLocalDateKey(a, timeZone) === getLocalDateKey(b, timeZone);
}

/**
 * Validasi aman URL eksternal agar hanya menerima protokol http:// atau https:// (mencegah javascript:/data: XSS).
 */
export function isSafeHttpUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
