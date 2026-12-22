import type { ContributionEvidence } from '../shared/contracts/contribution';
import { formatDisplayTimestamp } from '../module/daily-contribution/dateUtils';

interface EvidenceLinkProps {
  evidence: ContributionEvidence;
  isDemoData: boolean;
  label?: string;
}

/** Link to the underlying record. Demo links are clearly labelled as samples. */
export function EvidenceLink({ evidence, isDemoData, label }: EvidenceLinkProps) {
  const text = label ?? evidence.sourceRecordId;
  if (!evidence.sourceUrl) {
    return (
      <span className="evidence-chip" title={`${evidence.sourceSystem} record ${evidence.sourceRecordId}`}>
        {text}
        <span className="evidence-chip__tag">no link</span>
      </span>
    );
  }
  return (
    <a
      className="evidence-chip evidence-chip--link"
      href={evidence.sourceUrl}
      target="_blank"
      rel="noreferrer"
      title={`${evidence.sourceSystem} record ${evidence.sourceRecordId}${isDemoData ? ' (Demo Data sample link)' : ''}: ${evidence.recordTitle}`}
    >
      {text}
      <span aria-hidden="true" className="evidence-chip__arrow">
        ↗
      </span>
    </a>
  );
}

export function EvidenceLinks({
  records,
  isDemoData,
}: {
  records: ContributionEvidence[];
  isDemoData: boolean;
}) {
  if (records.length === 0) return null;
  const seen = new Set<string>();
  const unique = records.filter((record) => {
    const id = `${record.sourceSystem}|${record.sourceRecordId}|${record.eventType === 'implementation_evidence' ? 'impl' : 'record'}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return (
    <span className="evidence-links">
      {unique.map((record) => (
        <EvidenceLink
          key={`${record.sourceSystem}-${record.sourceRecordId}-${record.eventType}-${record.eventTimestamp}`}
          evidence={record}
          isDemoData={isDemoData}
          label={record.eventType === 'implementation_evidence' ? record.sourceRecordId : undefined}
        />
      ))}
    </span>
  );
}

/** Expandable list of full evidence fields for traceability. */
export function EvidenceDetails({
  records,
  isDemoData,
  title = 'View supporting evidence',
}: {
  records: ContributionEvidence[];
  isDemoData: boolean;
  title?: string;
}) {
  if (records.length === 0) return null;
  return (
    <details className="evidence-details">
      <summary>
        {title} ({records.length})
      </summary>
      <div className="evidence-records">
        {records.map((record) => (
          <div
            className="evidence-record"
            key={`${record.sourceSystem}-${record.sourceRecordId}-${record.eventType}-${record.eventTimestamp}-${record.details ?? ''}`}
          >
            <div className="evidence-record__head">
              <EvidenceLink evidence={record} isDemoData={isDemoData} />
              <span className="evidence-record__type">{record.eventType.replace(/_/g, ' ')}</span>
              <span className="evidence-record__time">
                {formatDisplayTimestamp(record.eventTimestamp)}
              </span>
            </div>
            <div className="evidence-record__title">{record.recordTitle}</div>
            <div className="evidence-record__meta">
              Source: {record.sourceSystem}
              {isDemoData ? ' (Demo Data)' : ''} · Record: {record.sourceRecordId}
              {record.details ? ` · ${record.details}` : ''}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
