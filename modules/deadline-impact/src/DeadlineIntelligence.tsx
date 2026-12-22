import { useEffect, useState, type ReactNode } from 'react';
import type { SnapshotSource } from './adapters/ports';
import { Icon } from './components/icons';
import { PageHeader, RiskBadge } from './components/ui';
import { formatDate, plural, workingDays } from './engine/format';
import { buildRecoveryPlan } from './engine/recommendations';
import { isEmptyScenario } from './engine/simulator';
import { CriticalPath } from './sections/CriticalPath';
import { DeadlineOverview } from './sections/DeadlineOverview';
import { DependencyGraph } from './sections/DependencyGraph';
import { InteractiveTimeline } from './sections/InteractiveTimeline';
import { Recommendations } from './sections/Recommendations';
import { RecoverySimulator } from './sections/RecoverySimulator';
import { RiskRegister } from './sections/RiskRegister';
import { RootCauseAnalysis } from './sections/RootCauseAnalysis';
import { useWorkspace, WorkspaceProvider, type Entry } from './services/workspace';
import type { Scenario } from './types/forecast';

interface Section {
  id: string;
  title: string;
  /** The section's main result, shown beside its title so it can stay closed. */
  summary(entry: Entry, scenario: Scenario): string;
  content(show: (id: string) => void): ReactNode;
  startsOpen?: boolean;
}

const VIEWS: { title: string; sections: Section[] }[] = [
  { title: 'Deadline overview', sections: [
    { id: 'deadline-overview', title: 'Deadline overview', summary: () => '', content: (show) => <DeadlineOverview onShowPlan={() => show('recommendations')} />, startsOpen: true },
  ] },
  { title: 'Schedule', sections: [
    { id: 'interactive-timeline', title: 'Interactive timeline', content: () => <InteractiveTimeline />, startsOpen: true,
      summary: ({ forecast }) => (forecast.predictedFinish ? `Finishes ${formatDate(forecast.predictedFinish)}` : 'No forecast') },
    { id: 'critical-path', title: 'Critical path', content: () => <CriticalPath />,
      summary: ({ forecast }) => forecast.criticalPath.map((id) => forecast.tasks.find((t) => t.task.taskId === id)!.task.key).join(' → ') || 'None' },
    { id: 'dependency-graph', title: 'Dependency graph', content: () => <DependencyGraph />,
      summary: ({ snapshot, forecast }) => `${plural(forecast.dependencies.length, 'link')}, ${plural(snapshot.blockers.filter((b) => !b.resolved).length, 'blocked task')}` },
  ] },
  { title: 'Risks and causes', sections: [
    { id: 'root-cause-analysis', title: 'Root cause analysis', content: () => <RootCauseAnalysis />, startsOpen: true,
      summary: ({ forecast }) => (forecast.rootCauses.length ? plural(forecast.rootCauses.length, 'cause') : 'No causes') },
    { id: 'risk-register', title: 'Risk register', content: () => <RiskRegister />, startsOpen: true,
      summary: ({ forecast }) => `${plural(forecast.risks.length, 'risk')}, ${forecast.risks.filter((r) => r.level === 'high' || r.level === 'critical').length} high or critical` },
  ] },
  { title: 'Recovery', sections: [
    { id: 'recommendations', title: 'Recommendations', content: (show) => <Recommendations onTry={() => show('recovery-simulator')} />, startsOpen: true,
      summary: ({ snapshot, forecast }) => plural(buildRecoveryPlan(snapshot, forecast).steps.length, 'step') },
    { id: 'recovery-simulator', title: 'Recovery simulator', content: () => <RecoverySimulator />,
      summary: (_, scenario) => (isEmptyScenario(scenario) ? 'Test your own changes' : 'Changes being tested') },
  ] },
];
const viewOf = (id: string | null | undefined) => Math.max(0, VIEWS.findIndex((v) => v.sections.some((s) => s.id === id)));

/** The page on its own, for a host that already provides the workspace. A new `target` opens its section. */
export function DeadlinePage({ target }: { target?: { section: string | null } }) {
  const { entries, current, scenario, selectProject, isDemo } = useWorkspace();
  const { snapshot, forecast } = current;
  const [view, setView] = useState(() => viewOf(target?.section));
  const [open, setOpen] = useState(() => new Set(VIEWS.flatMap((v) => v.sections.filter((s) => s.startsOpen).map((s) => s.id))));
  const [scrollTarget, setScrollTarget] = useState<{ id: string } | null>(null);

  const show = (id: string) => {
    setView(viewOf(id));
    setOpen((all) => new Set(all).add(id));
    setScrollTarget({ id });
  };
  useEffect(() => { if (target?.section) show(target.section); }, [target]);
  // Runs after the section has been drawn.
  useEffect(() => { if (scrollTarget) document.getElementById(scrollTarget.id)?.scrollIntoView(); }, [scrollTarget]);
  const toggle = (id: string) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 pb-10">
      <PageHeader title="Deadline Intelligence" subtitle={`Forecast as of ${formatDate(snapshot.asOf)}${isDemo ? ' · Demo data, source links are placeholders' : ''}`}>
        <label className="flex items-center gap-2 text-[13px] text-muted">
          Project
          <select className="field text-ink" value={snapshot.projectId} onChange={(e) => selectProject(e.target.value)}>
            {entries.map(({ snapshot: s }) => <option key={s.projectId} value={s.projectId}>{s.client}: {s.name}</option>)}
          </select>
        </label>
      </PageHeader>
      <div className="sticky top-0 z-10 -mx-6 mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 bg-canvas px-6 py-2">
        <nav aria-label="Views" className="flex gap-1 overflow-x-auto rounded-full bg-card p-1 shadow-(--card-shadow)">
          {VIEWS.map(({ title }, i) => (
            <button
              key={title} aria-current={view === i ? 'true' : undefined} onClick={() => setView(i)}
              className={`rounded-full px-4 py-1.5 text-[13px] font-medium whitespace-nowrap ${view === i ? 'bg-brand text-on-brand' : 'text-muted hover:bg-hover hover:text-ink'}`}
            >
              {title}
            </button>
          ))}
        </nav>
        {view > 0 && forecast.predictedFinish && (
          <p className="flex items-center gap-3 py-2 text-[13px] text-muted">
            {formatDate(forecast.predictedFinish)}, {forecast.delayDays ? `${workingDays(forecast.delayDays)} late` : 'on time'} <RiskBadge level={forecast.riskLevel} />
          </p>
        )}
      </div>
      {/* A new key clears filters when the project changes. The overview has none, and keeps focus on its project list. */}
      <main key={view ? `${view}:${snapshot.projectId}` : 'overview'} className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {VIEWS[view]!.sections.map((section, _, all) => {
          const { id, title } = section;
          const isOpen = open.has(id);
          if (all.length === 1) return <section key={id} id={id} aria-label={title} className="grid grid-cols-[minmax(0,1fr)] gap-4">{section.content(show)}</section>;
          return (
            <section key={id} id={id} aria-labelledby={`${id}-title`} className="scroll-mt-16">
              <h2 id={`${id}-title`}>
                <button aria-expanded={isOpen} onClick={() => toggle(id)} className={`flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left ${isOpen ? 'py-2' : 'card px-5 py-4 hover:border-line-strong'}`}>
                  <Icon name="chevron" className={`size-4 text-muted ${isOpen ? 'rotate-90' : ''}`} />
                  <span className="text-base font-semibold">{title}</span>
                  <span className="text-[13px] text-muted">{section.summary(current, scenario)}</span>
                </button>
              </h2>
              {isOpen && <div className="mt-1 mb-4 grid grid-cols-[minmax(0,1fr)] gap-4">{section.content(show)}</div>}
            </section>
          );
        })}
      </main>
    </div>
  );
}

/** The whole page. Mount it with a live `source`; it needs no router. */
export function DeadlineIntelligence({ source, projectId }: { source: SnapshotSource; projectId?: string }) {
  return <WorkspaceProvider source={source} initialProjectId={projectId}><DeadlinePage /></WorkspaceProvider>;
}
