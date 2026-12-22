import type {
  ContributionEvidence,
  DashboardData,
  Pulse,
} from '../../shared/contracts/contribution';

/**
 * Digest for Member 3 / Member 4 consumers: completed-work and
 * functional-outcome evidence without any UI dependency.
 */
export interface OutcomeEvidenceDigest {
  generatedAt: string;
  referenceDate: string;
  isDemoData: boolean;
  outcomes: Array<{
    outcomeId: string;
    title: string;
    projectKey: string;
    isUnmapped: boolean;
    isComplete: boolean;
    pulse: Pulse;
    completedAt?: string;
    targetDate?: string;
    facts: string[];
    inferredRisks: string[];
    blockers: Array<{
      workItemKey: string;
      reason: string;
      waitingOnTeam?: string;
      waitingOnKeys: string[];
      crossTeam: boolean;
    }>;
    workItemKeys: string[];
    evidence: ContributionEvidence[];
  }>;
}

/** Digest for Member 3: daily progress summary with evidence references. */
export interface DailyProgressDigest {
  date: string;
  periodStart: string;
  periodEnd: string;
  pulse: Pulse;
  pulseExplanation: string;
  achieved: DashboardData['brief']['achieved'];
  remaining: DashboardData['brief']['remaining'];
  blocked: DashboardData['brief']['blocked'];
  needsAttention: DashboardData['brief']['needsAttention'];
  confirmedFacts: string[];
  inferredRisks: string[];
}

export function extractDailyProgressSummary(data: DashboardData): DailyProgressDigest {
  return {
    date: data.brief.date,
    periodStart: data.range.startDate,
    periodEnd: data.range.endDate,
    pulse: data.brief.pulse,
    pulseExplanation: data.brief.pulseExplanation,
    achieved: data.brief.achieved,
    remaining: data.brief.remaining,
    blocked: data.brief.blocked,
    needsAttention: data.brief.needsAttention,
    confirmedFacts: data.brief.facts,
    inferredRisks: data.brief.inferredRisks,
  };
}

export function extractOutcomeEvidence(data: DashboardData): OutcomeEvidenceDigest {
  return {
    generatedAt: data.source.generatedAt,
    referenceDate: data.source.referenceDate,
    isDemoData: data.isDemoData,
    outcomes: data.outcomes.map((outcome) => ({
      outcomeId: outcome.id,
      title: outcome.title,
      projectKey: outcome.projectKey,
      isUnmapped: outcome.isUnmapped,
      isComplete: outcome.isComplete,
      pulse: outcome.pulse,
      completedAt: outcome.completedAt,
      targetDate: outcome.targetDate,
      facts: outcome.facts,
      inferredRisks: outcome.inferredRisks,
      blockers: outcome.blockers.map((blocker) => ({
        workItemKey: blocker.workItemKey,
        reason: blocker.reason,
        waitingOnTeam: blocker.waitingOnTeam,
        waitingOnKeys: blocker.waitingOnKeys,
        crossTeam: blocker.crossTeam,
      })),
      workItemKeys: outcome.workItems.map((item) => item.key),
      evidence: outcome.evidence,
    })),
  };
}
