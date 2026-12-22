import type { DataGap } from '../shared/contracts/contribution';

export function DataGapsNotice({ gaps }: { gaps: DataGap[] }) {
  if (gaps.length === 0) return null;
  return (
    <section className="section section--gaps" aria-labelledby="gaps-heading">
      <div className="card card--gaps">
        <h2 id="gaps-heading">Data limitations and gaps</h2>
        <p className="muted">
          Missing or incomplete data is shown here and is never counted as completed work or
          recorded progress.
        </p>
        <ul>
          {gaps.map((gap) => (
            <li key={`${gap.code}-${gap.message}`}>
              <span className="gap-code">{gap.code.replace(/_/g, ' ')}</span> {gap.message}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
