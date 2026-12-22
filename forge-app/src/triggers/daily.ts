import { setLastSync } from '../shared/storage';

/**
 * Daily scheduled trigger. Shared hook where each module's refresh job is called:
 *   Member 2: roll up daily contributions
 *   Member 3: recompute forecasts
 *   Member 4: re-run drift detection
 * Add each call below; keep work short (Forge functions are free up to 200k GB-s/month).
 */
export const handler = async () => {
  await setLastSync(new Date().toISOString());
  return { status: 'ok' };
};
