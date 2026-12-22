import type { Pulse, WorkItemState } from '../shared/contracts/contribution';
import { pulseLabel, stateLabel } from '../module/daily-contribution/scope';

export function PulseBadge({ pulse }: { pulse: Pulse }) {
  return <span className={`pulse-badge pulse-badge--${pulse}`}>{pulseLabel(pulse)}</span>;
}

export function StateBadge({ state }: { state: WorkItemState }) {
  return <span className={`state-badge state-badge--${state}`}>{stateLabel(state)}</span>;
}

export function KindBadge({ kind }: { kind: 'confirmed' | 'inferred' }) {
  return (
    <span className={`tag ${kind === 'inferred' ? 'tag--inferred' : 'tag--fact'}`}>
      {kind === 'inferred' ? 'Inferred risk' : 'Confirmed'}
    </span>
  );
}
