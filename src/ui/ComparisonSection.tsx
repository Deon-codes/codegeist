import type {
  ProjectContributionSummary,
  TeamContributionSummary,
} from '../shared/contracts/contribution';
import { EvidenceLinks } from './Evidence';
import { PulseBadge } from './badges';
import { EmptyState } from './States';

export function ComparisonSection({
  projects,
  teams,
  isDemoData,
}: {
  projects: ProjectContributionSummary[];
  teams: TeamContributionSummary[];
  isDemoData: boolean;
}) {
  return (
    <section className="section" id="comparison" aria-labelledby="comparison-heading">
      <div className="section__head">
        <div>
          <p className="eyebrow">Project and department comparison</p>
          <h2 id="comparison-heading">Where work stands across projects and teams</h2>
          <p className="section__sub">
            Compare with workload and project complexity in mind. This module does not create
            employee leaderboards, productivity scores, or performance rankings.
          </p>
        </div>
      </div>

      <h3 className="subheading">Projects</h3>
      {projects.length === 0 ? (
        <EmptyState title="No projects match the current filters">
          Change the project or team filters to compare project progress.
        </EmptyState>
      ) : (
        <div className="project-grid">
          {projects.map((summary) => (
            <article key={summary.project.key} className={`project-card project-card--${summary.pulse}`}>
              <header className="project-card__head">
                <div>
                  <span className="project-pill">{summary.project.key}</span>
                  <h4>{summary.project.name}</h4>
                </div>
                <PulseBadge pulse={summary.pulse} />
              </header>
              <p className="project-card__pulse">{summary.pulseExplanation}</p>

              <dl className="stat-grid">
                <div>
                  <dt>Completed in period</dt>
                  <dd>{summary.completedInPeriod}</dd>
                </div>
                <div>
                  <dt>Open work items</dt>
                  <dd>{summary.openWorkItems}</dd>
                </div>
                <div>
                  <dt>In progress</dt>
                  <dd>{summary.inProgressWork}</dd>
                </div>
                <div>
                  <dt>Blocked</dt>
                  <dd>{summary.blockedWork}</dd>
                </div>
                <div>
                  <dt>Outcomes complete</dt>
                  <dd>
                    {summary.completedOutcomes} of {summary.completedOutcomes + summary.incompleteOutcomes}
                  </dd>
                </div>
                <div>
                  <dt>Outcomes advanced</dt>
                  <dd>{summary.outcomesAdvanced}</dd>
                </div>
              </dl>

              {summary.outcomeSummaries.length > 0 && (
                <div className="project-card__block">
                  <h5>Functional outcomes</h5>
                  <ul className="compact-list">
                    {summary.outcomeSummaries.map((outcome) => (
                      <li key={outcome.id}>
                        <span>
                          {outcome.isUnmapped ? 'Unmapped work items' : outcome.title}
                          {!outcome.isUnmapped && (
                            <span className="muted">
                              {' '}
                              — {outcome.completed} of {outcome.total} completed, {outcome.open} open
                              {outcome.blocked > 0 ? `, ${outcome.blocked} blocked` : ''}
                            </span>
                          )}
                        </span>
                        {outcome.isUnmapped ? (
                          <span className="completion-badge completion-badge--unmapped">Unmapped</span>
                        ) : (
                          <span className="compact-badges">
                            {outcome.isComplete && (
                              <span className="completion-badge completion-badge--complete">Complete</span>
                            )}
                            <PulseBadge pulse={outcome.pulse} />
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {summary.teamsInvolvedInIncompleteOutcomes.length > 0 && (
                <div className="project-card__block">
                  <h5>Teams involved in incomplete outcomes</h5>
                  <div className="pill-row">
                    {summary.teamsInvolvedInIncompleteOutcomes.map((team) => (
                      <span className="team-pill" key={team}>
                        {team}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {summary.blockedDependencies.length > 0 && (
                <div className="project-card__block">
                  <h5>Blocked dependencies</h5>
                  <ul className="compact-list">
                    {summary.blockedDependencies.map((dependency) => (
                      <li key={dependency.workItemKey} className="compact-list__stacked">
                        <div>
                          <strong>{dependency.workItemKey}</strong> {dependency.title}
                          {dependency.waitingOnTeam
                            ? ` — waiting on ${dependency.waitingOnTeam}`
                            : ''}
                        </div>
                        <EvidenceLinks records={dependency.evidence} isDemoData={isDemoData} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <ul className="project-card__facts">
                {summary.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
              {summary.inferredRisks.length > 0 && (
                <div className="inferred-box">
                  {summary.inferredRisks.map((risk) => (
                    <p key={risk}>
                      <span className="tag tag--inferred">Inferred</span> {risk}
                    </p>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <h3 className="subheading">Teams and departments</h3>
      {teams.length === 0 ? (
        <EmptyState title="No teams match the current filters">
          Change the project, team, or employee filters to compare teams.
        </EmptyState>
      ) : (
        <div className="table-wrap card card--table">
          <table className="data-table data-table--compare">
            <caption className="sr-only">
              Team workload and outcome involvement. Values are not performance scores.
            </caption>
            <thead>
              <tr>
                <th scope="col">Team / department</th>
                <th scope="col">Work items in view</th>
                <th scope="col">Completed in period</th>
                <th scope="col">Open (blocked)</th>
                <th scope="col">Outcomes advanced</th>
                <th scope="col">Incomplete outcomes with open work</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((summary) => (
                <tr key={summary.team}>
                  <td>
                    <strong>{summary.team}</strong>
                    <div className="muted">{summary.department}</div>
                  </td>
                  <td>{summary.totalWorkItems}</td>
                  <td>{summary.completedInPeriod}</td>
                  <td>
                    {summary.openWorkItems} ({summary.blockedWork} blocked)
                  </td>
                  <td>{summary.outcomesAdvanced}</td>
                  <td>
                    {summary.incompleteOutcomesWithOpenWork.length === 0 ? (
                      <span className="muted">None</span>
                    ) : (
                      <ul className="compact-list">
                        {summary.incompleteOutcomesWithOpenWork.map((outcome) => (
                          <li key={outcome.outcomeId}>
                            {outcome.title} ({outcome.openItemKeys.join(', ')})
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td>
                    <PulseBadge pulse={summary.pulse} />
                    <div className="muted team-status-note">{summary.pulseExplanation}</div>
                    <div className="muted team-status-note">{summary.workloadNote}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
