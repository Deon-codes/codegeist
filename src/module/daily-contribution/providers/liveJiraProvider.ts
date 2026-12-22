import type {
  ContributionDataProvider,
  ContributionSnapshot,
} from '../../../shared/contracts/contribution';
import { todayKey } from '../dateUtils';

export class IntegrationUnavailableError extends Error {
  readonly code = 'INTEGRATION_UNAVAILABLE';

  constructor(message: string) {
    super(message);
    this.name = 'IntegrationUnavailableError';
  }
}

/**
 * Adapter contract owned by Member 5's Atlassian integration layer.
 * An implementation calls Jira Cloud REST API v3 and maps the response into a
 * ContributionSnapshot. See docs/member-2-daily-contribution.md.
 */
export interface JiraIssueSource {
  loadSnapshot(args: { referenceDate: string }): Promise<ContributionSnapshot>;
}

export const LIVE_JIRA_UNAVAILABLE_MESSAGE =
  'Live Jira integration is not connected. This module needs a Forge resolver (owned by Member 5) that reads Jira Cloud work items and maps them to a ContributionSnapshot. Demo Data is available for demonstration.';

/**
 * Live Jira provider. It never fabricates Jira data: if no JiraIssueSource is
 * wired in, it raises a clear IntegrationUnavailableError so the dashboard can
 * explain that live data is unavailable.
 */
export function createLiveJiraProvider(source?: JiraIssueSource): ContributionDataProvider {
  return {
    id: 'live-jira',
    label: 'Live Jira',
    isDemoData: false,
    async loadSnapshot(referenceDate?: string): Promise<ContributionSnapshot> {
      if (!source) {
        throw new IntegrationUnavailableError(LIVE_JIRA_UNAVAILABLE_MESSAGE);
      }
      return source.loadSnapshot({ referenceDate: referenceDate ?? todayKey() });
    },
  };
}
