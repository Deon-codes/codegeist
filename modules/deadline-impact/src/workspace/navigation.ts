import { useEffect, useState } from 'react';
import type { IconName } from '../components/icons';

export type PageId = 'dashboard' | 'projects' | 'team' | 'contributions' | 'deadline' | 'drift' | 'reports' | 'notifications' | 'settings';
export type MyPageId = '' | 'meetings' | 'tasks' | 'calendar' | 'projects' | 'notifications' | 'settings';
export interface Place { area: 'lead' | 'me' | 'login' | 'invite' | 'unknown'; page: PageId; myPage: MyPageId; section: string | null }

interface Item<Id> { id: Id; label: string; icon: IconName }
export interface Group<Id> { label: string; items: Item<Id>[] }
export const LEAD_PAGES: Group<PageId>[] = [
  { label: 'Overview', items: [
    { id: 'dashboard', label: 'Command Centre', icon: 'dashboard' },
    { id: 'reports', label: 'Reports & Insights', icon: 'brief' },
  ] },
  { label: 'People', items: [
    { id: 'team', label: 'Team Execution', icon: 'people' },
    { id: 'contributions', label: 'Daily Contributions', icon: 'calendar' },
  ] },
  { label: 'Delivery', items: [
    { id: 'projects', label: 'Project Intelligence', icon: 'folder' },
    { id: 'deadline', label: 'Deadline Intelligence', icon: 'clock' },
    { id: 'drift', label: 'Drift Intelligence', icon: 'drift' },
  ] },
  { label: 'Workspace', items: [
    { id: 'notifications', label: 'Notifications', icon: 'bell' },
    { id: 'settings', label: 'Integrations & Settings', icon: 'link' },
  ] },
];
export const MY_PAGES: Group<MyPageId>[] = [
  { label: 'My work', items: [
    { id: '', label: 'Overview', icon: 'dashboard' },
    { id: 'meetings', label: 'Meeting Assistant', icon: 'message' },
    { id: 'tasks', label: 'My Tasks', icon: 'check' },
    { id: 'calendar', label: 'Calendar', icon: 'calendar' },
    { id: 'projects', label: 'My Projects', icon: 'folder' },
  ] },
  { label: 'Workspace', items: [
    { id: 'notifications', label: 'Notifications', icon: 'bell' },
    { id: 'settings', label: 'Integrations & Settings', icon: 'link' },
  ] },
];
const has = <Id extends string>(groups: Group<Id>[], id: string): id is Id => groups.some((g) => g.items.some((i) => i.id === id));

/** "#/deadline/risk-register" opens a page at one of its sections. */
export const linkTo = (page: PageId, section?: string) => `#/${page}${section ? `/${section}` : ''}`;
export const linkToMine = (page: MyPageId) => `#/me${page ? `/${page}` : ''}`;

/**
 * Links in device notifications and calendar events, and the way back from
 * Google and Atlassian, were made before the employee pages moved to "#/me".
 * Returns the new address, or null when the address is already right.
 */
export function currentAddress(hash: string, lead: boolean): string | null {
  const [, page, rest] = /^#?\/?([^/?]*)(.*)$/.exec(hash)!;
  if (!page || page === 'login' || page === 'invite') return lead ? linkTo('dashboard') : linkToMine('');
  if (page === 'tasks' || page === 'meetings' || page === 'calendar') return `#/me/${page}${rest}`;
  if (!lead && (page === 'notifications' || page === 'settings' || page === 'projects')) return `#/me/${page}${rest}`;
  return null;
}
export function parsePlace(hash: string): Place {
  const [page = '', second = ''] = hash.replace(/^#?\/?/, '').split('?')[0]!.split('/');
  const place: Place = { area: 'unknown', page: 'dashboard', myPage: '', section: second || null };
  if (page === 'me') return has(MY_PAGES, second) ? { ...place, area: 'me', myPage: second } : place;
  if (page === 'login' || page === 'invite') return { ...place, area: page };
  if (!page || has(LEAD_PAGES, page)) return { ...place, area: 'lead', page: (page || 'dashboard') as PageId };
  return place;
}

export function usePlace(): Place {
  const [place, setPlace] = useState(() => parsePlace(location.hash));
  useEffect(() => {
    const update = () => setPlace(parsePlace(location.hash));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return place;
}
