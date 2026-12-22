import type { LeadershipOverview } from '../shared/contracts/contribution';
import { formatDisplayDate } from '../module/daily-contribution/dateUtils';
import { toDateKey } from '../module/daily-contribution/dateUtils';
import { EvidenceLinks } from './Evidence';
import { PulseBadge } from './badges';

export function OverviewSection({
  overview,
  rangeLabel,
}: {
  overview: LeadershipOverview;
  rangeLabel: string;
}) {
  const notStarted = overview.pendingWork - overview.inProgressWork - overview.blockedWork;
  return (
    <section className="section" aria-labelledby="overview-heading">
      <div className="section__head">
        <div>
          <p className="eyebrow">Leadership overview</p>
          <h2 id="overview-heading">What the organization has advanced</h2>
          <p className="section__sub">
            Period: {rangeLabel}. Counts come from recorded work items and are not employee
            performance measures.
          </p>
        </div>
      </div>

      <div className={`pulse-banner pulse-banner--${overview.pulse}`}>
        <div className="pulse-banner__head">
          <span className="pulse-banner__label">Overall project pulse</span>
          <PulseBadge pulse={overview.pulse} />
        </div>
        <p className="pulse-banner__explanation">{overview.pulseExplanation}</p>
        {overview.inferredRisks.length > 0 && (
          <div className="pulse-banner__risks">
            <span className="tag tag--inferred">Inferred risks, not confirmed facts</span>
            <ul>
              {overview.inferredRisks.map((risk) => (
                <li key={risk}>{risk}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="metric-grid">
        <MetricCard
          label="Work items completed"
          value={overview.totalCompleted}
          note="Completed in the selected period using completion date or Done transition evidence."
        />
        <MetricCard
          label="Functional outcomes advanced"
          value={overview.outcomesAdvanced}
          note="Outcomes in view with completed work or recorded progress in the period."
        />
        <MetricCard
          label="Active blockers"
          value={overview.activeBlockers}
          note={`${overview.crossTeamDependencies.length} cross-team dependenc${overview.crossTeamDependencies.length === 1 ? 'y' : 'ies'} awaiting action.`}
          tone={overview.activeBlockers > 0 ? 'danger' : undefined}
        />
        <MetricCard
          label="Pending work"
          value={overview.pendingWork}
          note={`${overview.inProgressWork} in progress, ${overview.blockedWork} blocked, ${notStarted} not started.`}
        />
        <MetricCard
          label="Projects needing attention"
          value={overview.projectsNeedingAttention.length}
          note={
            overview.projectsNeedingAttention.length > 0
              ? overview.projectsNeedingAttention
                  .map((project) => project.project.name)
                  .join(', ')
              : 'No project in the current view needs attention.'
          }
          tone={overview.projectsNeedingAttention.length > 0 ? 'warning' : undefined}
        />
        <MetricCard
          label="Cross-team dependencies"
          value={overview.crossTeamDependencies.length}
          note="Blocked work items that wait on another team, as recorded in Jira."
        />
      </div>

      <div className="two-col">
        <div className="card">
          <h3>Projects requiring managerial attention</h3>
          {overview.projectsNeedingAttention.length === 0 ? (
            <p className="muted">No project in the current view has an outcome that needs attention or is at risk.</p>
          ) : (
            <ul className="attention-list">
              {overview.projectsNeedingAttention.map((project) => (
                <li key={project.project.key}>
                  <div className="attention-list__head">
                    <strong>
                      {project.project.key} — {project.project.name}
                    </strong>
                    <PulseBadge pulse={project.pulse} />
                  </div>
                  <p>{project.pulseExplanation}</p>
                  <ul className="mini-facts">
                    {project.facts.slice(0, 3).map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <h3>Cross-team dependencies awaiting action</h3>
          {overview.crossTeamDependencies.length === 0 ? (
            <p className="muted">No cross-team dependency is recorded on work items in the current view.</p>
          ) : (
            <ul className="attention-list">
              {overview.crossTeamDependencies.map((dependency) => (
                <li key={dependency.workItemKey}>
                  <div className="attention-list__head">
                    <strong>
                      {dependency.workItemKey}: {dependency.title}
                    </strong>
                    <span className="route-pill">
                      {dependency.team ?? 'Unassigned'} → {dependency.waitingOnTeam ?? 'Unknown team'}
                    </span>
                  </div>
                  <p>{dependency.reason}</p>
                  <p className="muted">
                    Waiting on {dependency.waitingOnKeys.join(', ') || 'an unlisted record'}
                    {dependency.blockedSince
                      ? ` · since ${formatDisplayDate(toDateKey(dependency.blockedSince))}`
                      : ''}
                    {' · '}
                    {dependency.reasonSource === 'recorded' ? 'recorded reason' : 'derived from issue link'}
                  </p>
                  <EvidenceLinks records={dependency.evidence} isDemoData={overview.isDemoData} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {overview.crossProjectWork.length > 0 && (
        <div className="card">
          <h3>Cross-project work competing for attention</h3>
          <p className="muted">
            People with open work items in more than one project. This shows shared attention, not
            performance.
          </p>
          <ul className="attention-list attention-list--inline">
            {overview.crossProjectWork.map((entry) => (
              <li key={entry.employeeId}>
                <strong>{entry.employeeName}</strong> ({entry.team}):{' '}
                {entry.projects
                  .map(
                    (project) =>
                      `${project.projectName} (${project.openItemKeys.join(', ')})`,
                  )
                  .join(' · ')}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="two-col">
        <div className="card card--facts">
          <h3>Confirmed facts</h3>
          <ul className="fact-list">
            {overview.confirmedFacts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </div>
        <div className="card card--risks">
          <h3>Inferred risks</h3>
          {overview.inferredRisks.length === 0 ? (
            <p className="muted">No inferred delivery risks were generated from the available evidence.</p>
          ) : (
            <ul className="fact-list">
              {overview.inferredRisks.map((risk) => (
                <li key={risk}>
                  <span className="tag tag--inferred">Inferred</span> {risk}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function MetricCard({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: number;
  note: string;
  tone?: 'danger' | 'warning';
}) {
  return (
    <div className={`metric-card${tone ? ` metric-card--${tone}` : ''}`}>
      <span className="metric-card__label">{label}</span>
      <span className="metric-card__value">{value}</span>
      <span className="metric-card__note">{note}</span>
    </div>
  );
}
