export function LoadingState() {
  return (
    <div className="state-panel" role="status" aria-live="polite" aria-busy="true">
      <div className="skeleton skeleton--title" />
      <div className="skeleton skeleton--line" />
      <div className="metric-grid">
        {Array.from({ length: 6 }).map((_, index) => (
          <div className="skeleton skeleton--card" key={index} />
        ))}
      </div>
      <div className="skeleton skeleton--block" />
      <p className="state-panel__text">Loading contribution intelligence…</p>
    </div>
  );
}

interface ErrorStateProps {
  message: string;
  isLiveUnavailable: boolean;
  onRetry: () => void;
  onUseDemo: () => void;
}

export function ErrorState({ message, isLiveUnavailable, onRetry, onUseDemo }: ErrorStateProps) {
  return (
    <section className="state-panel state-panel--error" role="alert">
      <span className="state-panel__icon" aria-hidden="true">
        !
      </span>
      <div>
        <h2>{isLiveUnavailable ? 'Live Jira integration is not connected' : 'The dashboard data could not be loaded'}</h2>
        <p className="state-panel__text">{message}</p>
        {isLiveUnavailable && (
          <p className="state-panel__text">
            Nothing is shown as live data. Demo Data is available to demonstrate the module until Member 5
            connects the shared Jira resolver.
          </p>
        )}
        <div className="state-panel__actions">
          <button type="button" className="button button--primary" onClick={onUseDemo}>
            Use Demo Data
          </button>
          <button type="button" className="button" onClick={onRetry}>
            Retry connection
          </button>
        </div>
      </div>
    </section>
  );
}

export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
