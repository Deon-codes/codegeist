export type SourceId = 'demo' | 'live-jira';

interface DashboardHeaderProps {
  sourceId: SourceId;
  onSourceChange: (sourceId: SourceId) => void;
  day: string;
  onDayChange: (day: string) => void;
  periodDays: number;
  onPeriodChange: (days: number) => void;
  projectKey: string;
  onProjectChange: (key: string) => void;
  team: string;
  onTeamChange: (team: string) => void;
  employeeId: string;
  onEmployeeChange: (id: string) => void;
  projects: Array<{ key: string; name: string }>;
  teams: string[];
  employees: Array<{ id: string; name: string; team: string }>;
  isDemo: boolean;
  hasSnapshot: boolean;
}

export function DashboardHeader(props: DashboardHeaderProps) {
  const {
    sourceId,
    onSourceChange,
    day,
    onDayChange,
    periodDays,
    onPeriodChange,
    projectKey,
    onProjectChange,
    team,
    onTeamChange,
    employeeId,
    onEmployeeChange,
    projects,
    teams,
    employees,
    isDemo,
    hasSnapshot,
  } = props;

  return (
    <header className="topbar">
      <div className="topbar__main">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            C
          </span>
          <span className="brand__name">ChronoSync</span>
        </div>
        <span className="topbar__divider" aria-hidden="true" />
        <div className="topbar__module">
          <span className="topbar__eyebrow">Module</span>
          <h1>Daily Contribution Intelligence</h1>
        </div>
        <div className="topbar__right">
          {isDemo && hasSnapshot && <span className="badge badge--demo">Demo Data</span>}
          <label className="source-select">
            <span>Data source</span>
            <select
              value={sourceId}
              onChange={(event) => onSourceChange(event.target.value as SourceId)}
            >
              <option value="demo">Demo Data</option>
              <option value="live-jira">Live Jira (not connected)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="filterbar" role="search" aria-label="Dashboard filters">
        <label className="field">
          <span>Brief date</span>
          <input type="date" value={day} onChange={(event) => onDayChange(event.target.value || day)} />
        </label>
        <label className="field">
          <span>Period</span>
          <select value={periodDays} onChange={(event) => onPeriodChange(Number(event.target.value))}>
            <option value={1}>Selected day only</option>
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
          </select>
        </label>
        <label className="field">
          <span>Project</span>
          <select value={projectKey} onChange={(event) => onProjectChange(event.target.value)}>
            <option value="all">All projects</option>
            {projects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.key} — {project.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Team / department</span>
          <select value={team} onChange={(event) => onTeamChange(event.target.value)}>
            <option value="all">All teams</option>
            {teams.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Employee</span>
          <select value={employeeId} onChange={(event) => onEmployeeChange(event.target.value)}>
            <option value="all">All employees</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name} ({employee.team})
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button button--quiet"
          onClick={() => {
            onProjectChange('all');
            onTeamChange('all');
            onEmployeeChange('all');
          }}
        >
          Clear filters
        </button>
      </div>
    </header>
  );
}
