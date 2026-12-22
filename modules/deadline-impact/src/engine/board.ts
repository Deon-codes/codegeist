import type { TaskForecast } from '../types/forecast';
import type { IsoDate } from '../types/shared';
import { addCalendarDays } from './calendar';

export interface Span { from: IsoDate; to: IsoDate }

/** The Monday on or before a date. */
export function mondayOf(date: IsoDate): IsoDate {
  return addCalendarDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** Mondays of every week that touches the date's month. */
export function weeksOfMonth(date: IsoDate): IsoDate[] {
  const month = date.slice(0, 7);
  const weeks: IsoDate[] = [];
  for (let monday = mondayOf(`${month}-01`); monday.slice(0, 7) <= month; monday = addCalendarDays(monday, 7)) weeks.push(monday);
  return weeks;
}

/** When a task is really worked on: actual dates where known, forecast dates for the rest. */
export function workSpan({ task, forecastStart, forecastFinish }: TaskForecast): Span | null {
  const to = task.status === 'done' ? task.actualFinish ?? forecastFinish : forecastFinish;
  if (!to) return null;
  const from = task.actualStart ?? (task.status === 'done' ? task.plannedStart : forecastStart) ?? to;
  return { from: from < to ? from : to, to };
}

/** Puts spans on as few rows as possible, with no two on one row sharing a day. */
export function packRows<T extends Span>(items: T[]): (T & { row: number })[] {
  const lastDay: IsoDate[] = [];
  return [...items]
    .sort((a, b) => a.from.localeCompare(b.from) || b.to.localeCompare(a.to))
    .map((item) => {
      const free = lastDay.findIndex((day) => day < item.from);
      const row = free < 0 ? lastDay.length : free;
      lastDay[row] = item.to;
      return { ...item, row };
    });
}
