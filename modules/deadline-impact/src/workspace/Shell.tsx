import { useEffect, useMemo, useRef, useState } from 'react';
import { buildMockDashboardData, type BaselineDashboardData } from '../../../project-drift/src/dashboard/mock-report';
import { Icon, type IconName } from '../components/icons';
import { DeadlinePage } from '../DeadlineIntelligence';
import { useWorkspace } from '../services/workspace';
import { actionAlerts } from './alerts';
import { Dashboard } from './Dashboard';
import { DriftPage } from './DriftPage';
import { DailyContributionsPage, PersonalExecutionPage } from './ModulePages';
import { linkTo, usePlace, type PageId } from './navigation';

const LEAD = { name: 'Maya Chen', initials: 'MC' };
const PAGES: { label: string; icon: IconName; page?: PageId }[] = [
  { label: 'Dashboard', icon: 'dashboard', page: 'dashboard' },
  { label: 'Project Intelligence', icon: 'folder' },
  { label: 'Team Execution', icon: 'people' },
  { label: 'Daily Contributions', icon: 'calendar', page: 'contributions' },
  { label: 'Personal Execution', icon: 'check', page: 'personal' },
  { label: 'Deadline Intelligence', icon: 'clock', page: 'deadline' },
  { label: 'Drift Intelligence', icon: 'drift', page: 'drift' },
];

function Sidebar({ current }: { current: PageId }) {
  return (
    <aside className="flex shrink-0 flex-col bg-[#0f172a] text-[#cbd5e1] md:w-60">
      <p className="flex items-center gap-2.5 px-4 py-4 text-[17px] font-semibold text-white max-md:hidden">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M12 2l9 5v10l-9 5-9-5V7zM3 7l18 10M21 7L3 17" /></svg>
        ChronoSync
      </p>
      <div className="mx-2.5 mb-3 flex items-center gap-2.5 rounded-lg border border-[#334155] bg-[#1e293b] px-3 py-2 max-md:hidden">
        <Icon name="folder" className="size-5" />
        <p className="text-[13px] leading-tight font-medium text-white">Demo workspace<span className="block font-normal text-[#94a3b8]">Project lead view</span></p>
      </div>
      <nav aria-label="Project Lead Workspace" className="flex gap-1 px-2.5 max-md:overflow-x-auto max-md:py-2 md:flex-col">
        {PAGES.map(({ label, icon, page }) => page ? (
          <a
            key={label} href={linkTo(page)} aria-current={page === current ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium whitespace-nowrap ${page === current ? 'bg-[#263449] text-white' : 'hover:bg-[#1e293b]'}`}
          >
            <Icon name={icon} />{label}
          </a>
        ) : (
          <span key={label} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] whitespace-nowrap text-[#8391a7] max-md:hidden">
            <Icon name={icon} />{label}<span className="ml-auto rounded-full bg-[#1e293b] px-1.5 text-[11px]">Soon</span>
          </span>
        ))}
      </nav>
      <div className="mt-auto flex items-center gap-2.5 border-t border-[#263449] px-4 py-3.5 max-md:hidden">
        <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-[#475569] text-xs font-semibold text-white">{LEAD.initials}</span>
        <p className="text-[13px] leading-tight font-medium text-white">{LEAD.name}<span className="block font-normal text-[#94a3b8]">Demo user</span></p>
      </div>
    </aside>
  );
}

function Search() {
  const { entries, selectProject } = useWorkspace();
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  const wanted = query.trim().toLowerCase();
  const results = wanted ? entries.flatMap(({ snapshot: s }) => [
    { id: s.projectId, projectId: s.projectId, title: s.name, note: s.client, section: 'deadline-overview' },
    ...s.tasks.map((t) => ({ id: t.taskId, projectId: s.projectId, title: `${t.key} ${t.title}`, note: s.name, section: 'interactive-timeline' })),
  ]).filter((r) => `${r.title} ${r.note}`.toLowerCase().includes(wanted)).slice(0, 7) : [];
  const open = (r: (typeof results)[number]) => {
    selectProject(r.projectId);
    location.hash = linkTo('deadline', r.section);
    setQuery('');
  };
  return (
    <form role="search" className="relative w-full max-w-sm" onSubmit={(e) => { e.preventDefault(); if (results[0]) open(results[0]); }} onKeyDown={(e) => e.key === 'Escape' && setQuery('')}>
      <Icon name="search" className="pointer-events-none absolute top-2 left-2.5 size-[18px] text-muted" />
      <input ref={input} aria-label="Search projects and tasks" placeholder="Search projects and tasks" value={query} onChange={(e) => setQuery(e.target.value)} className="field w-full py-2 pr-10 pl-9" />
      <kbd className="pointer-events-none absolute top-2 right-3 font-sans text-xs text-muted">⌘K</kbd>
      {wanted && (
        <ul className="card absolute inset-x-0 top-full z-30 mt-1 overflow-hidden py-1 shadow-lg">
          {results.map((r) => (
            <li key={`${r.projectId}:${r.id}`}>
              <button type="button" onClick={() => open(r)} className="w-full px-3 py-2 text-left text-[13px] hover:bg-brand-soft focus-visible:bg-brand-soft">{r.title}<span className="block text-muted">{r.note}</span></button>
            </li>
          ))}
          {!results.length && <li className="px-3 py-2 text-[13px] text-muted">Nothing found</li>}
        </ul>
      )}
    </form>
  );
}

export function Shell() {
  const place = usePlace();
  const { entries } = useWorkspace();
  const [drift, setDrift] = useState<BaselineDashboardData | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { void buildMockDashboardData().then((versions) => setDrift(versions[0] ?? null)); }, []);
  useEffect(() => {
    const target = place.section && document.getElementById(place.section);
    if (target) target.scrollIntoView();
    else scroller.current?.scrollTo(0, 0);
  }, [place]);
  const alerts = useMemo(() => actionAlerts(entries, drift), [entries, drift]);
  const title = PAGES.find((p) => p.page === place.page)!.label;

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <Sidebar current={place.page} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-white px-6">
          <p className="mr-auto text-[13px] whitespace-nowrap text-muted max-lg:hidden">Workspace <span aria-hidden="true" className="mx-1.5">›</span> <span className="font-semibold text-ink">{title}</span></p>
          <Search />
          <a href={linkTo('dashboard', 'action-alerts')} aria-label={`${alerts.length} action alerts`} className="relative rounded-lg p-1.5 hover:bg-canvas">
            <Icon name="bell" className="size-5" />
            {alerts.length > 0 && <span className="absolute -top-0.5 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#dc2626] px-1 text-[10px] font-semibold text-white">{alerts.length}</span>}
          </a>
        </div>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          {place.page === 'dashboard' && <Dashboard lead={LEAD.name} drift={drift} alerts={alerts} />}
          {place.page === 'contributions' && <DailyContributionsPage />}
          {place.page === 'personal' && <PersonalExecutionPage />}
          {place.page === 'deadline' && <DeadlinePage target={place} />}
          {place.page === 'drift' && <DriftPage />}
        </div>
      </div>
    </div>
  );
}
