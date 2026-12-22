import type { FunctionalOutcomeView } from '../shared/contracts/contribution';
import { formatDisplayDate } from '../module/daily-contribution/dateUtils';
import { pulseLabel } from '../module/daily-contribution/scope';
import { EvidenceDetails, EvidenceLinks } from './Evidence';
import { PulseBadge, StateBadge } from './badges';
import { EmptyState } from './States';

export function OutcomeSection({
  outcomes,
  isDemoData,
}: {
  outcomes: FunctionalOutcomeView[];
  isDemoData: boolean;
}) {
  const mapped = outcomes.filter((outcome) => !outcome.isUnmapped);
  const unmapped = outcomes.filter((outcome) => outcome.isUnmapped);
  return (
    <section className="section" id="outcomes" aria-labelledby="outcomes-heading">
      <div className="section__head">
        <div>
          <p className="eyebrow">Functional outcome mapping</p>
          <h2 id="outcomes-heading">What the work adds up to</h2>
          <p className="section__sub">
            Work items are grouped only by Jira epic, parent-child links, documented links, or
            configured mappings. An outcome is complete only when all linked work items and
            acceptance criteria are satisfied and no blocker remains.
          </p>
        </div>
      </div>

      {outcomes.length === 0 && (
        <EmptyState title="No functional outcomes are in the current view">
          Change the project, team, employee, or date filters. Work without a reliable relationship
          is labelled as unmapped, not guessed.
        </EmptyState>
      )}

      <div className="outcome-list">
        {mapped.map((outcome) => (
          <OutcomeCard key={outcome.id} outcome={outcome} isDemoData={isDemoData} />
        ))}
      </div>

      {unmapped.length > 0 && (
        <div className="unmapped-group">
          <div className="unmapped-group__head">
            <h3>Unmapped work items</h3>
            <p className="muted">
              These work items have no reliable link to a functional outcome. They stay visible and
              are excluded from outcome completion claims.
            </p>
          </div>
          <div className="outcome-list">
            {unmapped.map((outcome) => (
              <OutcomeCard key={outcome.id} outcome={outcome} isDemoData={isDemoData} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function OutcomeCard({
  outcome,
  isDemoData,
}: {
  outcome: FunctionalOutcomeView;
  isDemoData: boolean;
}) {
  const { progress } = outcome;
  const pct = (count: number) => (progress.total > 0 ? `${(count / progress.total) * 100}%` : '0%');
  const satisfied = outcome.acceptanceCriteria.filter((criterion) => criterion.satisfied).length;
  const rowEvidence = (item: FunctionalOutcomeView['workItems'][number]) =>
    item.evidence.filter(
      (record) => record.eventType === 'work_item' || record.eventType === 'implementation_evidence',
    );

  return (
    <article
      className={`outcome-card outcome-card--${outcome.pulse}${outcome.isUnmapped ? ' outcome-card--unmapped' : ''}`}
      id={outcome.id}
    >
      <header className="outcome-card__head">
        <div className="outcome-card__title">
          <div className="outcome-card__meta">
            <span className="project-pill">{outcome.projectKey}</span>
            <span>{outcome.projectName}</span>
            {outcome.epicKey && <span>Epic {outcome.epicKey}</span>}
            {outcome.targetDate && <span>Target {formatDisplayDate(outcome.targetDate)}</span>}
          </div>
          <h3>{outcome.title}</h3>
          {outcome.description && <p className="muted">{outcome.description}</p>}
          <p className="mapping-note">{outcome.mappingSummary}</p>
        </div>
        <div className="outcome-card__badges">
          {!outcome.isUnmapped && <PulseBadge pulse={outcome.pulse} />}
          {outcome.isUnmapped ? (
            <span className="completion-badge completion-badge--unmapped">Unmapped</span>
          ) : (
            <span
              className={`completion-badge ${outcome.isComplete ? 'completion-badge--complete' : 'completion-badge--open'}`}
            >
              {outcome.isComplete ? 'Outcome complete' : 'Not yet deliverable'}
            </span>
          )}
        </div>
      </header>

      {!outcome.isUnmapped && (
        <>
          <div className="progress-row">
            <div
              className="progress-bar"
              role="img"
              aria-label={`${progress.completed} of ${progress.total} work items completed, ${progress.inProgress} in progress, ${progress.blocked} blocked, ${progress.pending} pending`}
            >
              <span className="progress-bar__seg progress-bar__seg--completed" style={{ width: pct(progress.completed) }} />
              <span className="progress-bar__seg progress-bar__seg--progress" style={{ width: pct(progress.inProgress) }} />
              <span className="progress-bar__seg progress-bar__seg--blocked" style={{ width: pct(progress.blocked) }} />
              <span className="progress-bar__seg progress-bar__seg--pending" style={{ width: pct(progress.pending) }} />
            </div>
            <div className="progress-legend">
              <span><i className="dot dot--completed" />Completed {progress.completed} of {progress.total}</span>
              <span><i className="dot dot--progress" />In progress {progress.inProgress}</span>
              <span><i className="dot dot--blocked" />Blocked {progress.blocked}</span>
              <span><i className="dot dot--pending" />Pending {progress.pending}</span>
            </div>
          </div>

          <div className="interpretation">
            <span className="tag tag--fact">Evidence-based interpretation</span>
            <p className="interpretation__text">{outcome.interpretation.text}</p>
            <p className="interpretation__pulse">
              <strong>{pulseLabel(outcome.pulse)}:</strong> {outcome.pulseExplanation}
            </p>
            {outcome.inferredRisks.length > 0 && (
              <div className="inferred-box">
                {outcome.inferredRisks.map((risk) => (
                  <p key={risk}>
                    <span className="tag tag--inferred">Inferred</span> {risk}
                  </p>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {outcome.isUnmapped && (
        <div className="interpretation">
          <span className="tag tag--fact">Unmapped work</span>
          <p className="interpretation__text">{outcome.interpretation.text}</p>
          <p className="interpretation__pulse">{outcome.pulseExplanation}</p>
        </div>
      )}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Work item</th>
              <th scope="col">Team</th>
              <th scope="col">Assignee</th>
              <th scope="col">Status as of date</th>
              <th scope="col">Evidence</th>
            </tr>
          </thead>
          <tbody>
            {outcome.workItems.map((item) => (
              <tr key={item.key}>
                <td>
                  <span className="issue-key">{item.key}</span> <span>{item.title}</span>
                  {item.isDelayed && <span className="tag tag--warning">Overdue</span>}
                </td>
                <td>{item.team ?? 'Unassigned'}</td>
                <td>{item.assigneeName ?? 'Unassigned'}</td>
                <td>
                  <StateBadge state={item.state} /> <span className="status-text">{item.status}</span>
                  {item.blocker && <div className="blocker-note">Blocked: {item.blocker.reason}</div>}
                </td>
                <td>
                  <EvidenceLinks records={rowEvidence(item)} isDemoData={isDemoData} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {outcome.blockers.length > 0 && (
        <div className="callout callout--danger">
          <h4>Active blockers</h4>
          <ul>
            {outcome.blockers.map((blocker) => (
              <li key={blocker.workItemKey}>
                <strong>{blocker.workItemKey}</strong> ({blocker.team ?? 'Unassigned'}): {blocker.reason}
                {blocker.waitingOnTeam
                  ? ` Waiting on ${blocker.waitingOnTeam}${blocker.waitingOnKeys.length > 0 ? ` (${blocker.waitingOnKeys.join(', ')})` : ''}.`
                  : ''}{' '}
                <span className="muted">
                  [{blocker.reasonSource === 'recorded' ? 'recorded reason' : 'derived from issue link'}]
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!outcome.isUnmapped && outcome.acceptanceCriteria.length > 0 && (
        <div className="criteria">
          <h4>
            Acceptance criteria{' '}
            <span className="muted">
              {satisfied} of {outcome.acceptanceCriteria.length} satisfied
            </span>
          </h4>
          <ul>
            {outcome.acceptanceCriteria.map((criterion) => (
              <li key={criterion.id} className={criterion.satisfied ? 'is-met' : 'is-unmet'}>
                <span aria-hidden="true">{criterion.satisfied ? '✓' : '○'}</span>
                <span>
                  {criterion.label}
                  {criterion.workItemKey ? ` (${criterion.workItemKey})` : ''} — {criterion.detail}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <EvidenceDetails
        records={outcome.evidence}
        isDemoData={isDemoData}
        title="View outcome evidence"
      />
    </article>
  );
}
