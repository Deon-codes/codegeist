import { useEffect, useMemo, useState } from 'react';
import type {
  ContributionDataProvider,
  ContributionSnapshot,
  DashboardData,
  DataGap,
} from './shared/contracts/contribution';
import {
  buildDashboardData,
  createDashboardQuery,
  createLiveJiraProvider,
  demoDataProvider,
  todayKey,
} from './module/daily-contribution';
import { formatDisplayDate, formatDisplayTimestamp } from './module/daily-contribution/dateUtils';
import { DashboardHeader, type SourceId } from './ui/DashboardHeader';
import { ErrorState, LoadingState } from './ui/States';
import { OverviewSection } from './ui/OverviewSection';
import { OutcomeSection } from './ui/OutcomeSection';
import { ContributionSection } from './ui/ContributionSection';
import { DailyBriefSection } from './ui/DailyBriefSection';
import { ComparisonSection } from './ui/ComparisonSection';
import { DataGapsNotice } from './ui/DataGapsNotice';

const liveJiraProvider = createLiveJiraProvider();

interface AppProps {
  /** Demo data to show instead of the built-in sample. Pass a stable object. */
  demoProvider?: ContributionDataProvider;
  /** Live source. Defaults to the unconnected placeholder; a host that has Jira passes a connected one. */
  liveProvider?: ContributionDataProvider;
  /** Date (YYYY-MM-DD) the dashboard opens on. Defaults to the real date. */
  today?: string;
}

export function App({ demoProvider = demoDataProvider, liveProvider = liveJiraProvider, today }: AppProps = {}) {
  const [sourceId, setSourceId] = useState<SourceId>('demo');
  const [snapshot, setSnapshot] = useState<ContributionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [day, setDay] = useState(today ?? todayKey());
  const [periodDays, setPeriodDays] = useState(7);
  const [projectKey, setProjectKey] = useState('all');
  const [team, setTeam] = useState('all');
  const [employeeId, setEmployeeId] = useState('all');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSnapshot(null);
    (sourceId === 'demo' ? demoProvider : liveProvider)
      .loadSnapshot(today ?? todayKey())
      .then((loaded) => {
        if (cancelled) return;
        setSnapshot(loaded);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : String(caught));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceId, reloadToken, demoProvider, liveProvider, today]);

  const employeeOptions = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.employees
      .filter(
        (employee) =>
          (team === 'all' || employee.team === team) &&
          (projectKey === 'all' ||
            snapshot.workItems.some(
              (item) => item.projectKey === projectKey && item.assigneeId === employee.id,
            )),
      )
      .map((employee) => ({ id: employee.id, name: employee.name, team: employee.team }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [snapshot, team, projectKey]);

  useEffect(() => {
    if (!snapshot) return;
    if (projectKey !== 'all' && !snapshot.projects.some((project) => project.key === projectKey)) {
      setProjectKey('all');
    }
    if (team !== 'all' && !snapshot.teams.some((entry) => entry.name === team)) {
      setTeam('all');
    }
  }, [snapshot, projectKey, team]);

  useEffect(() => {
    if (employeeId !== 'all' && !employeeOptions.some((employee) => employee.id === employeeId)) {
      setEmployeeId('all');
    }
  }, [employeeOptions, employeeId]);

  const query = useMemo(
    () => createDashboardQuery(day, periodDays, { projectKey, team, employeeId }),
    [day, periodDays, projectKey, team, employeeId],
  );
  const dashboard = useMemo<DashboardData | null>(
    () => (snapshot ? buildDashboardData(snapshot, query) : null),
    [snapshot, query],
  );

  const projects = snapshot?.projects.map((project) => ({ key: project.key, name: project.name })) ?? [];
  const teams = snapshot?.teams.map((entry) => entry.name) ?? [];

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to dashboard
      </a>
      <DashboardHeader
        sourceId={sourceId}
        onSourceChange={setSourceId}
        day={day}
        onDayChange={setDay}
        periodDays={periodDays}
        onPeriodChange={setPeriodDays}
        projectKey={projectKey}
        onProjectChange={(next) => {
          setProjectKey(next);
          setEmployeeId('all');
        }}
        team={team}
        onTeamChange={(next) => {
          setTeam(next);
          setEmployeeId('all');
        }}
        employeeId={employeeId}
        onEmployeeChange={setEmployeeId}
        projects={projects}
        teams={teams}
        employees={employeeOptions}
        isDemo={snapshot?.isDemoData ?? false}
        hasSnapshot={Boolean(snapshot)}
      />

      <main className="page" id="main-content">
        {loading && <LoadingState />}
        {!loading && error && (
          <ErrorState
            message={error}
            isLiveUnavailable={sourceId === 'live-jira'}
            onRetry={() => setReloadToken((value) => value + 1)}
            onUseDemo={() => setSourceId('demo')}
          />
        )}
        {!loading && !error && dashboard && (
          <>
            {dashboard.isDemoData && <DemoBanner warnings={dashboard.snapshotWarnings} />}

            <div className="context-strip">
              <span>
                <strong>Period:</strong> {dashboard.range.label}
              </span>
              <span>
                <strong>Brief date:</strong> {formatDisplayDate(dashboard.brief.date)}
              </span>
              <span>
                <strong>Source:</strong> {dashboard.source.label}
              </span>
              <span>
                <strong>Snapshot:</strong> {formatDisplayTimestamp(dashboard.source.generatedAt)}
              </span>
            </div>

            <OverviewSection overview={dashboard.overview} rangeLabel={dashboard.range.label} />
            <OutcomeSection outcomes={dashboard.outcomes} isDemoData={dashboard.isDemoData} />
            <ContributionSection employees={dashboard.employees} isDemoData={dashboard.isDemoData} />
            <DailyBriefSection
              brief={dashboard.brief}
              isDemoData={dashboard.isDemoData}
              rangeLabel={dashboard.range.label}
            />
            <ComparisonSection
              projects={dashboard.projects}
              teams={dashboard.teams}
              isDemoData={dashboard.isDemoData}
            />
            <DataGapsNotice gaps={dashboard.overview.dataGaps} />

            <footer className="footer">
              <div>
                <strong>ChronoSync</strong> · Daily Contribution Intelligence · Member 2 module
              </div>
              <p>
                Statements come from deterministic aggregation of recorded work items. Each
                statement keeps a link to its source evidence. No LLM, Rovo, or external AI service
                is used. Counts are not employee performance scores.
              </p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}

function DemoBanner({ warnings }: { warnings: DataGap[] }) {
  const extra = warnings.filter((warning) => warning.code !== 'demo_data');
  return (
    <div className="demo-banner" role="note">
      <span className="badge badge--demo">Demo Data</span>
      <div>
        <strong>This dashboard is showing Demo Data.</strong> All people, projects, dates, and work
        items are realistic sample records anchored to today. Nothing is read from a live Jira
        site. {extra.map((warning) => warning.message).join(' ')}
      </div>
    </div>
  );
}
