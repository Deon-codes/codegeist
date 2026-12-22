const PATHS = {
  dashboard: 'M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6h-6v6H5a1 1 0 01-1-1z',
  folder: 'M3 7a1 1 0 011-1h5l2 2h8a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1z',
  people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 010 6.4M18 14.4c2.1.8 3.5 2.8 3.5 5.6',
  calendar: 'M5 6h14a1 1 0 011 1v12a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1zM4 10h16M8 3.5V7M16 3.5V7',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2',
  drift: 'M4 6h5c4 0 5 12 11 12M4 18h5c1.6 0 2.7-1.6 3.7-3.6M14.5 8.600C15.700 7 17.200 6 20 6M17.500 3.500L20 6l-2.500 2.500M17.500 15.500L20 18l-2.500 2.500',
  target: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16.500a4.500 4.500 0 100-9 4.500 4.500 0 000 9zM12 12v.01',
  warning: 'M12 4l9 16H3zM12 10v4M12 17v.01',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
  brief: 'M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 16v4M17 18h4',
  bell: 'M6 16v-5a6 6 0 0112 0v5l1.500 2h-15zM10 20.500h4',
  message: 'M5 5h14v10H10l-5 4z',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l4.500 4.500',
  check: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8.500 12l2.500 2.500 4.500-5',
  chevron: 'M9 6l6 6-6 6',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400',
  moon: 'M20 14.500A8.500 8.500 0 019.500 4a8.500 8.500 0 1010.500 10.500z',
  link: 'M4 8h13M14 5l3 3-3 3M20 16H7M10 13l-3 3 3 3',
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-[18px]' }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
