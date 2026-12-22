import { useEffect, useMemo, useState } from 'react';
import { VERDICTS } from '../index';
import type { Verdict } from '../index';
import {
  buildMockDashboardData,
  dashboardEvidence,
  dashboardProject,
  dashboardRetrievedAt,
} from './mock-report';
import type { BaselineDashboardData } from './mock-report';

const verdictClass = (verdict: Verdict): string =>
  `badge badge-${verdict.toLowerCase().replace(/\s+/g, '-')}`;

function formatTime(value: string): string {
  return value.replace('T', ' ').replace('.000Z', ' UTC').replace('Z', ' UTC');
}

/** `versions` replaces the built-in mock data. Newest baseline first. */
export function App({ versions }: { versions?: BaselineDashboardData[] } = {}) {
  const [data, setData] = useState<BaselineDashboardData[] | null>(versions ?? null);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [verdictFilter, setVerdictFilter] = useState<Verdict | 'all'>('all');

  useEffect(() => {
    let active = true;
    void (versions ? Promise.resolve(versions) : buildMockDashboardData()).then((result) => {
      if (!active) return;
      setData(result);
      setSelectedVersion(result[0]?.version ?? null);
    });
    return () => {
      active = false;
    };
  }, [versions]);

  const selected = useMemo(
    () => data?.find((d) => d.version === selectedVersion) ?? data?.[0] ?? null,
    [data, selectedVersion],
  );

  if (!selected) {
    return <main className="page">Loading drift findings...</main>;
  }

  const counts = Object.fromEntries(
    VERDICTS.map((v) => [v, selected.report.findings.filter((f) => f.verdict === v).length]),
  ) as Record<Verdict, number>;

  const findings = selected.report.findings.filter(
    (f) => verdictFilter === 'all' || f.verdict === verdictFilter,
  );

  return (
    <main className="page">
      <header className="header">
        <div>
          <p className="eyebrow">ChronoSync · Project Drift Detector · Member 4</p>
          <h1>Drift findings</h1>
          <p className="subtitle">
            {dashboardProject.name} ({dashboardProject.key}) — local mock data, no Forge app needed.
          </p>
        </div>
        <div className="meta">
          <span>Generated: {formatTime(selected.report.generatedAt)}</span>
          <span>Evidence retrieved: {formatTime(dashboardRetrievedAt)}</span>
          <span>All evidence is mock (isMock = true)</span>
        </div>
      </header>

      <section className="panel">
        <h2>Baseline version</h2>
        <div className="version-row">
          {data?.map((item) => (
            <button
              key={item.version}
              type="button"
              className={item.version === selected.version ? 'version active' : 'version'}
              onClick={() => setSelectedVersion(item.version)}
            >
              <strong>v{item.version}</strong>
              <span>{item.cause === 'initial' ? 'Initial baseline' : `Approved change (${item.changeRequestId})`}</span>
              <span className="small">{formatTime(item.createdAt)}</span>
            </button>
          ))}
        </div>
        <p className="small">
          Created by {selected.createdBy}. Verdicts below come from the deterministic rule engine.
          The dashboard shows drift findings only.
        </p>
      </section>

      <section className="summary-grid" aria-label="Verdict counts">
        {VERDICTS.map((verdict) => (
          <div key={verdict} className="summary-card">
            <span className={verdictClass(verdict)}>{verdict}</span>
            <strong>{counts[verdict]}</strong>
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Requirements</h2>
        <p className="small">
          Partial is shown only at requirement level. Approved remove/defer criteria are left out
          of the requirement status and listed separately.
        </p>
        <div className="requirement-list">
          {selected.summaries.map((summary) => (
            <article key={summary.requirementId} className="requirement">
              <div className="requirement-head">
                <h3>
                  {summary.requirementId} — {selected.requirementTitles[summary.requirementId] ?? 'Requirement'}
                </h3>
                <span className={verdictClass(summary.status as Verdict)}>{summary.status}</span>
              </div>
              <ul className="criteria">
                {summary.activeCriteria.map((line) => (
                  <li key={line.criterionId}>
                    <span className={verdictClass(line.verdict)}>{line.verdict}</span>
                    <span className="criterion-id">{line.criterionId}</span>
                    <span>{line.criterionText}</span>
                  </li>
                ))}
              </ul>
              {summary.removedByApprovedChange.length > 0 && (
                <div className="removed">
                  <strong>Left out of status — approved remove/defer:</strong>
                  <ul className="criteria">
                    {summary.removedByApprovedChange.map((line) => (
                      <li key={line.criterionId}>
                        <span className={verdictClass(line.verdict)}>{line.verdict}</span>
                        <span className="criterion-id">{line.criterionId}</span>
                        <span>{line.criterionText}</span>
                        {line.changeRequestId && (
                          <span className="small">({line.changeRequestId})</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="findings-head">
          <h2>Findings ({findings.length})</h2>
          <label className="filter">
            Verdict filter:{' '}
            <select
              value={verdictFilter}
              onChange={(event) => setVerdictFilter(event.target.value as Verdict | 'all')}
            >
              <option value="all">All</option>
              {VERDICTS.map((verdict) => (
                <option key={verdict} value={verdict}>
                  {verdict} ({counts[verdict]})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="finding-list">
          {findings.map((finding) => (
            <article key={finding.id} className="finding">
              <div className="finding-head">
                <span className={verdictClass(finding.verdict)}>{finding.verdict}</span>
                <h3>
                  <span className="criterion-id">{finding.criterionId}</span> {finding.criterionText}
                </h3>
                <span className="rule-id">{finding.ruleId}</span>
              </div>
              <p className="rationale">{finding.rationale}</p>

              {finding.origin && (
                <div className="origin">
                  <strong>Earliest origin:</strong> {finding.origin.summary} —{' '}
                  <a href={finding.origin.url} target="_blank" rel="noreferrer">
                    {finding.origin.sourceId}
                  </a>{' '}
                  ({finding.origin.source}, {formatTime(finding.origin.recordedAt)})
                  <blockquote>“{finding.origin.excerpt}”</blockquote>
                </div>
              )}

              {finding.sources.length > 0 && (
                <div className="sources">
                  <strong>Sources:</strong>
                  <ul>
                    {finding.sources.map((source) => (
                      <li key={source.evidenceId}>
                        <a href={source.url} target="_blank" rel="noreferrer">
                          {source.sourceId} — {source.title}
                        </a>{' '}
                        <span className="small">
                          ({source.source}, {formatTime(source.recordedAt)})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {finding.changeRequestId && (
                <p className="small">Change request: {finding.changeRequestId}</p>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Unrequested features ({selected.report.unrequestedFeatures.length})</h2>
        {selected.report.unrequestedFeatures.length === 0 ? (
          <p className="small">None found.</p>
        ) : (
          <div className="finding-list">
            {selected.report.unrequestedFeatures.map((feature) => (
              <article key={feature.id} className="finding">
                <h3>{feature.title}</h3>
                <p className="rationale">{feature.summary}</p>
                <p className="small">First seen: {formatTime(feature.firstSeenAt)}</p>
                <ul>
                  {feature.sources.map((source) => (
                    <li key={source.evidenceId}>
                      <a href={source.url} target="_blank" rel="noreferrer">
                        {source.sourceId} — {source.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer className="footer small">
        Mock evidence items loaded: {dashboardEvidence.length}. No live Atlassian calls. Verdict rules
        and the held-out evaluation are in <code>modules/project-drift/README.md</code>.
      </footer>
    </main>
  );
}
