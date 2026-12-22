import type { BriefItem, DailyLeadershipBrief } from '../shared/contracts/contribution';
import { formatDisplayDate } from '../module/daily-contribution/dateUtils';
import { EvidenceLinks } from './Evidence';
import { KindBadge, PulseBadge } from './badges';

export function DailyBriefSection({
  brief,
  isDemoData,
  rangeLabel,
}: {
  brief: DailyLeadershipBrief;
  isDemoData: boolean;
  rangeLabel: string;
}) {
  const sections: Array<{
    key: string;
    number: number;
    title: string;
    items: BriefItem[];
    empty: string;
  }> = [
    {
      key: 'achieved',
      number: 1,
      title: 'What was achieved',
      items: brief.achieved,
      empty: 'No completed work or recorded progress was found on this day.',
    },
    {
      key: 'remaining',
      number: 2,
      title: 'What remains',
      items: brief.remaining,
      empty: 'No incomplete outcomes or outstanding integration, review, or test work were found.',
    },
    {
      key: 'blocked',
      number: 3,
      title: 'What is blocked',
      items: brief.blocked,
      empty: 'No active blockers are recorded on work items in scope.',
    },
    {
      key: 'needsAttention',
      number: 4,
      title: 'What needs attention',
      items: brief.needsAttention,
      empty: 'No outcome or handoff needs managerial attention in the current view.',
    },
  ];

  return (
    <section className="section" id="daily-brief" aria-labelledby="brief-heading">
      <div className="section__head">
        <div>
          <p className="eyebrow">Daily leadership brief</p>
          <h2 id="brief-heading">Management summary for {formatDisplayDate(brief.date)}</h2>
          <p className="section__sub">
            Period in view: {rangeLabel}. Written from recorded evidence. Confirmed facts are
            separated from inferred risks. No AI model generated these statements.
          </p>
        </div>
      </div>

      {brief.isEmptyDay && (
        <div className="callout callout--info" role="status">
          No completed work or recorded progress was found on {formatDisplayDate(brief.date)}. The
          sections below show open, blocked, and attention items as of this day.
        </div>
      )}

      <div className="brief-grid">
        {sections.map((section) => (
          <article key={section.key} className="brief-card">
            <header className="brief-card__head">
              <span className="brief-card__num" aria-hidden="true">
                {section.number}
              </span>
              <h3>{section.title}</h3>
              <span className="brief-card__count">{section.items.length}</span>
            </header>
            {section.items.length === 0 ? (
              <p className="muted">{section.empty}</p>
            ) : (
              <ul className="brief-list">
                {section.items.map((item, index) => (
                  <li
                    key={`${section.key}-${index}`}
                    className={item.kind === 'inferred' ? 'brief-item brief-item--inferred' : 'brief-item'}
                  >
                    <div className="brief-item__text">
                      <KindBadge kind={item.kind} /> <span>{item.text}</span>
                    </div>
                    {item.evidence.length > 0 && (
                      <EvidenceLinks records={item.evidence.slice(0, 4)} isDemoData={isDemoData} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}

        <article className="brief-card brief-card--pulse">
          <header className="brief-card__head">
            <span className="brief-card__num" aria-hidden="true">
              5
            </span>
            <h3>Overall project pulse</h3>
            <PulseBadge pulse={brief.pulse} />
          </header>
          <p className="brief-pulse-explanation">{brief.pulseExplanation}</p>
          <div className="brief-pulse-cols">
            <div>
              <h4>Confirmed facts behind the assessment</h4>
              <ul className="fact-list">
                {brief.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4>Inferred risks</h4>
              {brief.inferredRisks.length === 0 ? (
                <p className="muted">No inferred risks were generated from the available evidence.</p>
              ) : (
                <ul className="fact-list">
                  {brief.inferredRisks.map((risk) => (
                    <li key={risk}>
                      <span className="tag tag--inferred">Inferred</span> {risk}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
