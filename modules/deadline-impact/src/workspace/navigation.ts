import { useEffect, useState } from 'react';

export type PageId = 'dashboard' | 'deadline' | 'drift';
export interface Place { page: PageId; section: string | null }

/** "#/deadline/risk-register" opens a page at one of its sections. */
export const linkTo = (page: PageId, section?: string) => `#/${page}${section ? `/${section}` : ''}`;

function read(): Place {
  const [page, section] = location.hash.replace(/^#\/?/, '').split('/');
  return { page: page === 'deadline' || page === 'drift' ? page : 'dashboard', section: section || null };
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
