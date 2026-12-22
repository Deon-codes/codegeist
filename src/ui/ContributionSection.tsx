import type {
  ContributionEvidence,
  EmployeeContributionSummary,
} from '../shared/contracts/contribution';
import { formatDisplayDate, formatDisplayTimestamp, toDateKey } from '../module/daily-contribution/dateUtils';
import { EvidenceDetails, EvidenceLinks } from './Evidence';
import { StateBadge } from './badges';
import { EmptyState } from './States';

export function ContributionSection({
  employees,
  isDemoData,
}: {
  employees: EmployeeContributionSummary[];
  isDemoData: boolean;
}) {
  return (
    <section className="section" id="contributions" aria-labelledby="contributions-heading">
      <div className="section__head">
        <div>
          <p className="eyebrow">Individual contribution intelligence</p>
          <h2 id="contributions-heading">Contributions across projects</h2>
          <p className="section__sub">
            Cards are sorted by name. Each contribution links to source evidence. Assignment alone
            is not treated as progress, and no employee ranking is calculated.
          </p>
        </div>
      </div>

      {employees.length === 0 ? (
        <EmptyState title="No employees match the current filters">
          Clear or change the project, team, or employee filters to see contributions.
        </EmptyState>
      ) : (
        <div className="employee-grid">
          {employees.map((summary) => (
            <EmployeeCard key={summary.employee.id} summary={summary} isDemoData={isDemoData} />
          ))}
        </div>
      )}
    </section>
  );
}

function EmployeeCard({
  summary,
  isDemoData,
}: {
  summary: EmployeeContributionSummary;
  isDemoData: boolean;
}) {
  const { employee } = summary;
  const initials = employee.name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const allEvidence: ContributionEvidence[] = [
    ...summary.completed.flatMap((event) => [event.evidence, ...event.relatedEvidence]),
    ...summary.progress.map((event) => event.evidence),
    ...summary.blockedTasks.flatMap((task) => task.evidence),
    ...summary.delayedTasks.flatMap((task) => task.evidence),
    ...summary.pendingResponsibilities.flatMap((task) => task.evidence),
  ].filter(
    (record, index, list) =>
      index ===
      list.findIndex(
        (other) =>
          other.sourceRecordId === record.sourceRecordId &&
          other.eventType === record.eventType &&
          other.eventTimestamp === record.eventTimestamp,
      ),
  );

  return (
    <article className="employee-card">
      <header className="employee-card__head">
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
        <div className="employee-card__identity">
          <h3>{employee.name}</h3>
          <p className="muted">
            {employee.team} · {employee.department}
          </p>
        </div>
        <div className="employee-card__counts">
          <span className="count-pill">{summary.completed.length} completed</span>
          <span className="count-pill">{summary.progress.length} progress record{summary.progress.length === 1 ? '' : 's'}</span>
        </div>
      </header>

      {summary.note && <p className="employee-note">{summary.note}</p>}

      <div className="employee-block">
        <h4>Completed in period</h4>
        {summary.completed.length === 0 ? (
          <p className="empty-inline">No work items completed in this period.</p>
        ) : (
          <ul className="contribution-list">
            {summary.completed.map((event) => (
              <li key={event.id}>
                <span className="issue-key">{event.workItemKey}</span> {event.workItemTitle}
                <div className="contribution-meta">
                  <span className="muted">Completed {formatDisplayTimestamp(event.timestamp)}</span>
                  <EvidenceLinks
                    records={[event.evidence, ...event.relatedEvidence]}
                    isDemoData={isDemoData}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="employee-block">
        <h4>Recorded progress on ongoing work</h4>
        {summary.progress.length === 0 ? (
          <p className="empty-inline">No recorded progress on ongoing work in this period.</p>
        ) : (
          <ul className="contribution-list">
            {summary.progress.map((event) => (
              <li key={event.id}>
                <span className="issue-key">{event.workItemKey}</span> {event.workItemTitle}
                <div className="contribution-summary">{event.summary}</div>
                <div className="contribution-meta">
                  <span className="muted">{formatDisplayTimestamp(event.timestamp)}</span>
                  <EvidenceLinks records={[event.evidence]} isDemoData={isDemoData} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(summary.blockedTasks.length > 0 || summary.delayedTasks.length > 0) && (
        <div className="employee-block employee-block--blocked">
          <h4>Blocked or delayed</h4>
          <ul className="contribution-list">
            {summary.blockedTasks.map((task) => (
              <li key={task.workItemKey}>
                <span className="issue-key">{task.workItemKey}</span> {task.title}
                <div className="contribution-summary">Blocked: {task.reason}</div>
                <div className="contribution-meta">
                  <span className="muted">
                    {task.waitingOnTeam ? `Waiting on ${task.waitingOnTeam}` : 'Waiting on another team'}
                    {task.waitingOnKeys.length > 0 ? ` (${task.waitingOnKeys.join(', ')})` : ''}
                    {task.blockedSince ? ` · since ${formatDisplayDate(toDateKey(task.blockedSince))}` : ''}
                  </span>
                  <EvidenceLinks records={task.evidence} isDemoData={isDemoData} />
                </div>
              </li>
            ))}
            {summary.delayedTasks.map((task) => (
              <li key={task.workItemKey}>
                <span className="issue-key">{task.workItemKey}</span> {task.title}
                <div className="contribution-summary">
                  Delayed: due {formatDisplayDate(task.dueDate)}, status is {task.status}.
                </div>
                <div className="contribution-meta">
                  <EvidenceLinks records={task.evidence} isDemoData={isDemoData} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="employee-block">
        <h4>Functional outcomes contributed to</h4>
        {summary.outcomes.length === 0 ? (
          <p className="empty-inline">
            No functional outcome advanced through recorded work from this employee in the period.
          </p>
        ) : (
          <ul className="outcome-ref-list">
            {summary.outcomes.map((outcome) => (
              <li key={outcome.outcomeId}>
                <div>
                  <strong>{outcome.title}</strong> <span className="muted">({outcome.projectKey})</span>
                </div>
                <div className="outcome-ref-list__meta">
                  {outcome.roles.map((role) => (
                    <span key={role} className={`role-badge role-badge--${role}`}>
                      {role}
                    </span>
                  ))}
                  <span className="muted">{outcome.workItemKeys.join(', ')}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="employee-block">
        <h4>Pending responsibilities</h4>
        {summary.pendingResponsibilities.length === 0 ? (
          <p className="empty-inline">No open responsibilities in the current scope.</p>
        ) : (
          <ul className="contribution-list">
            {summary.pendingResponsibilities.map((task) => (
              <li key={task.workItemKey}>
                <div className="pending-head">
                  <span className="issue-key">{task.workItemKey}</span> {task.title}
                  <StateBadge state={task.state} />
                </div>
                <div className="contribution-summary">{task.note}</div>
                <div className="contribution-meta">
                  <span className="muted">
                    {task.dueDate ? `Due ${formatDisplayDate(task.dueDate)}` : 'No due date'}
                  </span>
                  <EvidenceLinks
                    records={task.evidence.filter((record) => record.eventType === 'work_item')}
                    isDemoData={isDemoData}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <EvidenceDetails
        records={allEvidence}
        isDemoData={isDemoData}
        title="View supporting evidence"
      />
    </article>
  );
}
