import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SnapshotSource } from '../adapters/ports';
import { Icon } from '../components/icons';
import { DeadlinePage } from '../DeadlineIntelligence';
import { useWorkspace, WorkspaceProvider } from '../services/workspace';
import { actionAlerts } from './alerts';
import { messageOf, useAuth, useMe } from './auth';
import { Dashboard } from './Dashboard';
import { DriftPage } from './DriftPage';
import { LeadProvider, useLead } from './lead';
import { NotificationsPage, ProjectIntelligencePage, ReportsPage, SettingsPage, TeamExecutionPage } from './LeadPages';
import { DailyContributionsPage, EmployeePages } from './ModulePages';
import { currentAddress, LEAD_PAGES, linkTo, linkToMine, MY_PAGES, usePlace, type Group, type Place } from './navigation';
import { InvitationPage, LoginPage, Logo } from './SignIn';
import { useTheme } from './theme';

const pill = 'flex items-center gap-3 rounded-full px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap';

/** Only drawn for people the server lists as leads. It changes the view, never what they may do. */
function WorkspaceSwitch({ area }: { area: Place['area'] }) {
  if (!useMe().workspaces.includes('lead')) return null;
  return (
    <nav aria-label="Workspace" className="grid grid-cols-2 rounded-full bg-sunken p-1 text-center text-[13px] font-medium md:mx-3 md:mt-5">
      {[{ id: 'lead', label: 'Leadership', href: linkTo('dashboard') }, { id: 'me', label: 'My work', href: linkToMine('') }].map((w) => (
        <a key={w.id} href={w.href} aria-current={w.id === area ? 'true' : undefined} className={`rounded-full px-3 py-1.5 whitespace-nowrap ${w.id === area ? 'bg-card shadow-(--card-shadow)' : 'text-muted hover:text-ink'}`}>{w.label}</a>
      ))}
    </nav>
  );
}

function Sidebar<Id extends string>({ area, groups, current, link }: { area: Place['area']; groups: Group<Id>[]; current: Id | null; link(id: Id): string }) {
  const { user, demo } = useMe();
  return (
    <aside className="flex shrink-0 flex-col bg-frame md:w-60 md:overflow-y-auto">
      <p className="flex items-center gap-2.5 px-6 pt-6 text-[15px] font-semibold max-md:hidden"><Logo />ChronoSync</p>
      <p className="px-6 pt-6 text-[13px] text-muted max-md:hidden">Welcome back,<span className="block text-xl leading-tight font-semibold tracking-tight text-ink">{user.name}</span></p>
      <div className="max-md:hidden"><WorkspaceSwitch area={area} /></div>
      <nav aria-label="Pages" className="flex gap-1 px-3 max-md:overflow-x-auto max-md:py-2 md:mt-1 md:flex-col">
        {groups.map((group) => (
          <div key={group.label} role="group" aria-label={group.label} className="flex gap-1 md:flex-col">
            <p aria-hidden="true" className="px-3 pt-4 pb-1 text-[11px] font-medium tracking-wider text-muted uppercase max-md:hidden">{group.label}</p>
            {group.items.map(({ id, label, icon }) => (
              <a key={id} href={link(id)} aria-current={id === current ? 'page' : undefined} className={`${pill} ${id === current ? 'bg-inverse text-on-inverse' : 'hover:bg-hover'}`}><Icon name={icon} />{label}</a>
            ))}
          </div>
        ))}
      </nav>
      {demo && <p className="mt-auto px-6 py-5 text-xs text-muted max-md:hidden">Demo workspace, sample data</p>}
    </aside>
  );
}

function ThemeSwitch() {
  const [theme, setTheme] = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`} onClick={() => setTheme(next)} className="grid size-9 shrink-0 place-items-center rounded-full bg-card shadow-(--card-shadow) hover:bg-hover">
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}

function Account() {
  const { signOut } = useAuth();
  const { user } = useMe();
  const [error, setError] = useState<string | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menu.current?.contains(e.target as Node)) menu.current?.removeAttribute('open');
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, []);
  return (
    <details ref={menu} className="relative shrink-0">
      <summary aria-label={`Account: ${user.name}`} className="grid size-9 cursor-pointer list-none place-items-center rounded-full bg-inverse text-xs font-semibold text-on-inverse [&::-webkit-details-marker]:hidden">{user.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</summary>
      <div className="card absolute top-full right-0 z-30 mt-2 w-64 p-4 text-[13px] shadow-lg ring-1 ring-line">
        <p className="font-medium">{user.name}</p>
        <p className="truncate text-muted">{user.email}</p>
        <p className="mt-1 text-muted">{user.role === 'PROJECT_LEAD' ? 'Project lead' : 'Employee'}</p>
        <button className="btn mt-3 w-full justify-center" onClick={() => signOut().catch((reason) => setError(messageOf(reason)))}>Sign out</button>
        {error && <p role="alert" className="mt-2 text-bad-text">{error}</p>}
      </div>
    </details>
  );
}

function Frame({ sidebar, area, title, tools, place, children }: { sidebar: ReactNode; area: Place['area']; title: string; tools?: ReactNode; place: Place; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = place.section && document.getElementById(place.section);
    if (target) target.scrollIntoView();
    else scroller.current?.scrollTo(0, 0);
  }, [place]);
  return (
    <div className="h-dvh bg-backdrop lg:p-3">
      <div className="flex h-full flex-col overflow-hidden bg-frame md:flex-row lg:rounded-[28px]">
        {sidebar}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas md:my-2 md:mr-2 md:rounded-[22px]">
          <div className="flex shrink-0 flex-wrap items-center gap-3 px-6 py-3.5">
            <p className="mr-auto text-[13px] whitespace-nowrap text-muted max-lg:hidden">{area === 'me' ? 'My work' : 'Leadership'} <span aria-hidden="true" className="mx-1.5">›</span> <span className="font-semibold text-ink">{title}</span></p>
            <div className="mr-auto md:hidden"><WorkspaceSwitch area={area} /></div>
            {tools}
            <ThemeSwitch />
            <Account />
          </div>
          <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto">{children}</div>
        </div>
      </div>
    </div>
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
    <form role="search" className="relative min-w-40 flex-1 max-w-sm max-md:order-last max-md:basis-full max-md:max-w-none" onSubmit={(e) => { e.preventDefault(); if (results[0]) open(results[0]); }} onKeyDown={(e) => e.key === 'Escape' && setQuery('')}>
      <Icon name="search" className="pointer-events-none absolute top-2 left-2.5 size-[18px] text-muted" />
      <input ref={input} aria-label="Search projects and tasks" placeholder="Search projects and tasks" value={query} onChange={(e) => setQuery(e.target.value)} className="field w-full rounded-full border-transparent py-2 pr-10 pl-9" />
      <kbd className="pointer-events-none absolute top-2 right-3 font-sans text-xs text-muted">⌘K</kbd>
      {wanted && (
        <ul className="card absolute inset-x-0 top-full z-30 mt-1 overflow-hidden py-1 shadow-lg ring-1 ring-line">
          {results.map((r) => (
            <li key={`${r.projectId}:${r.id}`}>
              <button type="button" onClick={() => open(r)} className="w-full px-3 py-2 text-left text-[13px] hover:bg-hover focus-visible:bg-hover">{r.title}<span className="block text-muted">{r.note}</span></button>
            </li>
          ))}
          {!results.length && <li className="px-3 py-2 text-[13px] text-muted">Nothing found</li>}
        </ul>
      )}
    </form>
  );
}

const titleOf = <Id extends string>(groups: Group<Id>[], id: Id) => groups.flatMap((g) => g.items).find((i) => i.id === id)!.label;

function LeadPages({ place }: { place: Place }) {
  const { entries } = useWorkspace();
  const { projects, driftReports } = useLead();
  const { user } = useMe();
  const alerts = useMemo(() => actionAlerts(entries, Object.values(driftReports).flatMap((all) => all.slice(0, 1)), projects), [entries, driftReports, projects]);
  const { page } = place;
  return (
    <Frame
      area="lead" place={place} title={titleOf(LEAD_PAGES, page)}
      sidebar={<Sidebar area="lead" groups={LEAD_PAGES} current={page} link={linkTo} />}
      tools={<>
        <Search />
        <a href={linkTo('notifications')} aria-label={`${alerts.length} open alerts`} className="relative grid size-9 shrink-0 place-items-center rounded-full bg-card shadow-(--card-shadow) hover:bg-hover">
          <Icon name="bell" />
          {alerts.length > 0 && <span className="absolute -top-0.5 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-semibold text-on-brand">{alerts.length}</span>}
        </a>
      </>}
    >
      {page === 'dashboard' && <Dashboard lead={user.name} alerts={alerts} />}
      {page === 'projects' && <ProjectIntelligencePage />}
      {page === 'team' && <TeamExecutionPage />}
      {page === 'contributions' && <DailyContributionsPage />}
      {page === 'deadline' && <DeadlinePage target={place} />}
      {page === 'drift' && <DriftPage />}
      {page === 'reports' && <ReportsPage />}
      {page === 'notifications' && <NotificationsPage alerts={alerts} />}
      {page === 'settings' && <SettingsPage />}
    </Frame>
  );
}
function LeadWorkspace({ place }: { place: Place }) {
  const { projects } = useLead();
  const source = useMemo((): SnapshotSource => ({
    isDemo: projects.some((p) => p.isDemo), loadAll: async () => projects,
    load: async (id) => { const found = projects.find((p) => p.projectId === id); if (!found) throw new Error('Project not found.'); return found; },
  }), [projects]);
  if (!projects.length) {
    return (
      <Frame area="lead" place={place} title="No projects" sidebar={<Sidebar area="lead" groups={[]} current={null} link={linkTo} />}>
        <div className="p-10 text-center"><h1 className="text-xl font-semibold">You do not lead a project yet</h1><p className="mt-1 text-muted">Ask your workspace administrator to add you to one.</p></div>
      </Frame>
    );
  }
  return <WorkspaceProvider source={source}><LeadPages place={place} /></WorkspaceProvider>;
}

/** Shown for a wrong address or one this role may not open. The server refuses the data in any case. */
function NoAccess({ place }: { place: Place }) {
  const { workspaces } = useMe();
  const known = place.area === 'lead';
  return (
    <Frame area="me" place={place} title={known ? 'No access' : 'Page not found'} sidebar={<Sidebar area="me" groups={MY_PAGES} current={null} link={linkToMine} />}>
      <div className="grid justify-items-center gap-2 px-6 py-24 text-center">
        <h1 className="text-xl font-semibold">{known ? 'This page is for project leads' : 'This page does not exist'}</h1>
        <p className="text-muted">{known ? 'Your account can open your own work, tasks and projects.' : 'Check the address, or go back to your workspace.'}</p>
        <a className="btn btn-primary mt-3" href={workspaces.includes('lead') ? linkTo('dashboard') : linkToMine('')}>Go to my workspace</a>
      </div>
    </Frame>
  );
}

export function Shell() {
  const { state, refresh } = useAuth();
  const place = usePlace();
  const lead = state.status === 'in' && state.me.workspaces.includes('lead');
  const moved = state.status === 'in' ? currentAddress(location.hash, lead) : null;
  useEffect(() => { if (moved) location.replace(moved); }, [moved]);

  if (state.status === 'out') {
    return place.area === 'invite' && place.section ? <InvitationPage token={place.section} /> : <LoginPage ended={state.ended} />;
  }
  if (state.status === 'error') {
    return <main className="grid min-h-dvh place-content-center justify-items-center gap-3 p-6 text-center"><h1 className="text-xl font-semibold">ChronoSync could not be opened</h1><p role="alert" className="text-muted">{state.message}</p><button className="btn" onClick={() => void refresh()}>Try again</button></main>;
  }
  if (state.status === 'loading' || moved) return <main className="grid min-h-dvh place-content-center text-muted"><p role="status">Opening ChronoSync…</p></main>;

  const { user } = state.me;
  if (place.area === 'me') {
    return (
      <Frame area="me" place={place} title={titleOf(MY_PAGES, place.myPage)} sidebar={<Sidebar area="me" groups={MY_PAGES} current={place.myPage} link={linkToMine} />}>
        {/* The key keeps one person's data from ever showing for another. */}
        <EmployeePages key={user.id} userId={user.id} />
      </Frame>
    );
  }
  if (place.area === 'lead' && lead) return <LeadProvider key={user.id}><LeadWorkspace place={place} /></LeadProvider>;
  return <NoAccess place={place} />;
}
