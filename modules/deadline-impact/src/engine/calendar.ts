import type { WorkCalendar } from '../types/project';
import type { IsoDate } from '../types/shared';

const DAY_MS = 86_400_000;
/** Absorbs floating-point noise so 3.0000001 days is not rounded up to 4. */
export const EPSILON = 1e-6;

export const DEFAULT_CALENDAR: WorkCalendar = { workingWeekdays: [1, 2, 3, 4, 5], holidays: [] };

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function toTime(date: IsoDate): number {
  if (!isIsoDate(date)) throw new Error(`Invalid date: ${date}`);
  return Date.parse(`${date}T00:00:00Z`);
}

export function addCalendarDays(date: IsoDate, days: number): IsoDate {
  return new Date(toTime(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function calendarDaysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS);
}

export function isWorkingDay(date: IsoDate, calendar: WorkCalendar): boolean {
  const weekday = new Date(toTime(date)).getUTCDay();
  return calendar.workingWeekdays.includes(weekday) && !calendar.holidays.includes(date);
}

function assertUsable(calendar: WorkCalendar): void {
  if (!calendar.workingWeekdays.some((day) => day >= 0 && day <= 6)) {
    throw new Error('The work calendar has no working days.');
  }
}

/**
 * Working days in [from, to), negative when `to` is earlier.
 * With `from` = asOf, this is the day's offset on the engine's time axis.
 */
export function workingDaysBetween(from: IsoDate, to: IsoDate, calendar: WorkCalendar): number {
  if (to < from) return 0 - workingDaysBetween(to, from, calendar);
  let count = 0;
  for (let day = from; day < to; day = addCalendarDays(day, 1)) {
    if (isWorkingDay(day, calendar)) count += 1;
  }
  return count;
}

/** Working days from `from` up to and including `to`. Negative once `to` has passed. */
export function workingDaysThrough(from: IsoDate, to: IsoDate, calendar: WorkCalendar): number {
  return workingDaysBetween(from, addCalendarDays(to, 1), calendar);
}

/** The date of the working day at `index`, where 0 is the first on or after `from`. */
export function workingDayAt(from: IsoDate, index: number, calendar: WorkCalendar): IsoDate {
  assertUsable(calendar);
  let day = from;
  let remaining = index;
  for (;;) {
    if (isWorkingDay(day, calendar)) {
      if (remaining <= 0) return day;
      remaining -= 1;
    }
    day = addCalendarDays(day, 1);
  }
}

export const startDateOf = (asOf: IsoDate, offset: number, calendar: WorkCalendar): IsoDate =>
  workingDayAt(asOf, Math.floor(offset + EPSILON), calendar);

/** A task finishing at offset 3 finishes at the end of the third day (index 2). */
export const finishDateOf = (asOf: IsoDate, offset: number, calendar: WorkCalendar): IsoDate =>
  workingDayAt(asOf, Math.max(0, wholeDays(offset) - 1), calendar);

export const wholeDays = (offset: number): number => Math.ceil(offset - EPSILON);

/** Working days `actual` falls after `planned`. Negative when early. */
export function workingDaysLate(planned: IsoDate, actual: IsoDate, calendar: WorkCalendar): number {
  return workingDaysBetween(addCalendarDays(planned, 1), addCalendarDays(actual, 1), calendar);
}
