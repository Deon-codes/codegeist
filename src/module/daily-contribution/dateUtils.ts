/**
 * Date helpers for deterministic day-level aggregation.
 * All date keys use the local calendar format YYYY-MM-DD.
 */

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function dateKeyFromDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Convert a Date or timestamp string to a local date key (YYYY-MM-DD). */
export function toDateKey(input: Date | string): string {
  if (typeof input === 'string') {
    const hasZone = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(input);
    if (!hasZone) {
      const match = /^(\d{4}-\d{2}-\d{2})/.exec(input);
      if (match) return match[1];
    }
    return dateKeyFromDate(new Date(input));
  }
  return dateKeyFromDate(input);
}

export function todayKey(now: Date = new Date()): string {
  return dateKeyFromDate(now);
}

/** Add a whole number of days to a date key (UTC arithmetic avoids DST issues). */
export function addDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** Whole days from dateA to dateB (positive when dateB is later). */
export function daysBetween(dateA: string, dateB: string): number {
  const [ya, ma, da] = dateA.split('-').map(Number);
  const [yb, mb, db] = dateB.split('-').map(Number);
  const a = Date.UTC(ya, ma - 1, da);
  const b = Date.UTC(yb, mb - 1, db);
  return Math.round((b - a) / 86_400_000);
}

export function isWithinRange(timestamp: string, startDate: string, endDate: string): boolean {
  const key = toDateKey(timestamp);
  return key >= startDate && key <= endDate;
}

export function enumerateDateKeys(startDate: string, endDate: string): string[] {
  const keys: string[] = [];
  let current = startDate;
  let guard = 0;
  while (current <= endDate && guard < 3660) {
    keys.push(current);
    current = addDays(current, 1);
    guard += 1;
  }
  return keys;
}

/** Human-readable date, e.g. "22 Dec 2026". */
export function formatDisplayDate(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (!year || !month || !day) return dateKey;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Human-readable timestamp, e.g. "22 Dec 2026, 10:00". */
export function formatDisplayTimestamp(timestamp: string): string {
  const key = toDateKey(timestamp);
  const match = /T(\d{2}:\d{2})/.exec(timestamp);
  const time = match ? `, ${match[1]}` : '';
  return `${formatDisplayDate(key)}${time}`;
}

/** Build a local timestamp string from a date key and time components. */
export function timestampOn(dateKey: string, hour = 10, minute = 0): string {
  return `${dateKey}T${pad2(hour)}:${pad2(minute)}:00`;
}
