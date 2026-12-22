import type { IsoDate } from '../types/shared';

const full = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const short = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const asDate = (date: IsoDate) => new Date(`${date.slice(0, 10)}T00:00:00Z`);

export const formatDate = (date: IsoDate | null): string => (date ? full.format(asDate(date)) : 'No date');
export const formatDay = (date: IsoDate): string => short.format(asDate(date));
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
export const workingDays = (n: number): string => plural(n, 'working day');
