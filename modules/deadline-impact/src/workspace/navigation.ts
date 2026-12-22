import { useEffect, useState } from 'react';

export type PageId = 'dashboard' | 'deadline' | 'drift' | 'contributions' | 'personal';
export interface Place { page: PageId; section: string | null }

/** "#/deadline/risk-register" opens a page at one of its sections. */
export const linkTo = (page: PageId, section?: string) => `#/${page}${section ? `/${section}` : ''}`;

const isPage = (value: string | undefined): value is PageId =>
  value === 'deadline' || value === 'drift' || value === 'contributions' || value === 'personal';

function read(): Place {
  const [page, section] = location.hash.replace(/^#\/?/, '').split('/');
  return { page: isPage(page) ? page : 'dashboard', section: section || null };
}

export function usePlace(): Place {
  const [place, setPlace] = useState(read);
  useEffect(() => {
    const update = () => setPlace(read());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return place;
}
