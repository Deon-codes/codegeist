import { describe, expect, it } from 'vitest';
import { buildDashboardData, createDashboardQuery } from '../engine';
import { createDemoSnapshot } from '../providers/mockDataProvider';
import { addDays } from '../dateUtils';

const D = '2026-12-22';

function demo() {
  return createDemoSnapshot(D);
}

describe('daily leadership brief and summary generation', () => {
  it('summarises achievements, remaining work, blockers, and attention for the selected day', () => {
    const data = buildDashboardData(demo(), createDashboardQuery(D, 7));
    const brief = data.brief;

    expect(brief.isEmptyDay).toBe(false);
    expect(brief.pulse).toBe('at_risk');
    expect(brief.pulseExplanation).toMatch(/At risk/);

    const achievedText = brief.achieved.map((item) => item.text).join('\n');
    expect(achievedText).toContain('Completed AUTH-201');
    expect(achievedText).toContain('Progress recorded on AUTH-202');
    expect(achievedText).toContain('Progress recorded on AUTH-103');
    expect(achievedText).toContain('Cross-team progress on Session Management & Token Refresh');
    expect(achievedText).toContain('User Authentication advanced on this day');
    expect(achievedText).toContain('Session Management & Token Refresh advanced on this day');

    const remainingText = brief.remaining.map((item) => item.text).join('\n');
    expect(remainingText).toContain('User Authentication is not yet complete');
    expect(remainingText).toContain('Outstanding integration task: AUTH-104');
    expect(remainingText).toContain('Outstanding integration task: CHK-103');
    expect(remainingText).toContain('Pending review or testing: AUTH-106');
    expect(remainingText).toContain('Pending review or testing: AUTH-105');

    const blockedText = brief.blocked.map((item) => item.text).join('\n');
    expect(blockedText).toContain('AUTH-104');
    expect(blockedText).toContain('Waiting on team: Security');
    expect(blockedText).toContain('AUTH-105');
    expect(blockedText).toContain('Waiting on team: Integration');
    expect(blockedText).toContain('CHK-103');
    expect(blockedText).toContain('Waiting on team: Backend');
    expect(brief.blocked.every((item) => item.kind === 'confirmed')).toBe(true);

    const attentionText = brief.needsAttention.map((item) => item.text).join('\n');
    expect(attentionText).toContain('User Authentication cannot yet be considered complete');
    expect(attentionText).toContain('Cross-team handoff: AUTH-104');
    expect(attentionText).toContain('inferred');
    expect(brief.needsAttention.some((item) => item.kind === 'inferred')).toBe(true);
    expect(brief.needsAttention.some((item) => item.kind === 'confirmed')).toBe(true);
  });

  it('keeps evidence on every brief statement and separates facts from inferred risks', () => {
    const data = buildDashboardData(demo(), createDashboardQuery(D, 7));
    const allItems = [
      ...data.brief.achieved,
      ...data.brief.remaining,
      ...data.brief.blocked,
      ...data.brief.needsAttention,
    ];
    expect(allItems.length).toBeGreaterThan(0);
    for (const item of allItems) {
      expect(item.evidence.length).toBeGreaterThan(0);
      expect(item.evidence[0].sourceRecordId).toBeTruthy();
    }
    expect(data.brief.facts.some((fact) => fact.includes('Demo Data'))).toBe(true);
    expect(data.brief.facts.some((fact) => fact.includes('User Authentication') || fact.includes('Outcomes in view'))).toBe(true);
    expect(data.brief.inferredRisks.length).toBeGreaterThan(0);
    expect(data.brief.inferredRisks.every((risk) => risk.includes('inferred'))).toBe(true);
    expect(data.overview.confirmedFacts.some((fact) => fact.includes('8 work item(s) completed'))).toBe(true);
    expect(data.overview.confirmedFacts.some((fact) => fact.includes('4 functional outcome(s) advanced'))).toBe(true);
  });

  it('reports an empty day without inventing activity', () => {
    const opsToday = buildDashboardData(demo(), createDashboardQuery(D, 1, { projectKey: 'OPS' }));
    expect(opsToday.brief.isEmptyDay).toBe(true);
    expect(opsToday.brief.achieved).toHaveLength(0);
    expect(opsToday.brief.pulse).toBe('on_track');

    const longAgo = buildDashboardData(demo(), createDashboardQuery(addDays(D, -30), 1));
    expect(longAgo.brief.isEmptyDay).toBe(true);
    expect(longAgo.brief.achieved).toHaveLength(0);
    expect(longAgo.overview.totalCompleted).toBe(0);
    expect(longAgo.outcomes).toHaveLength(0);
    expect(longAgo.overview.pulseExplanation).toMatch(/No functional outcomes are in the current view/);
  });

  it('explains incomplete outcomes and outstanding security review as attention items', () => {
    const data = buildDashboardData(demo(), createDashboardQuery(D, 7));
    const auth = data.outcomes.find((outcome) => outcome.id === 'outcome-auth')!;
    expect(auth.interpretation.text).toContain('In progress: Configure authentication security');
    expect(auth.interpretation.text).toContain('Pending work: Complete security review of login flow');
    expect(auth.interpretation.text).toContain('Security review is complete');
    expect(auth.facts.some((fact) => fact.includes('2 of 6 work items are completed'))).toBe(true);
    expect(auth.inferredRisks.some((risk) => risk.includes('Release risk (inferred)'))).toBe(true);

    const attention = data.brief.needsAttention.map((item) => item.text).join('\n');
    expect(attention).toContain('Security review is complete');
    expect(attention).toContain('Security configuration is complete');
  });

  it('is not a performance leaderboard: employees are sorted by name, not output', () => {
    const data = buildDashboardData(demo(), createDashboardQuery(D, 7));
    const names = data.employees.map((entry) => entry.employee.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(JSON.stringify(data)).not.toMatch(/productivity score/i);
    expect(JSON.stringify(data)).not.toMatch(/leaderboard/i);

    const aisha = data.employees.find((entry) => entry.employee.name === 'Aisha Khan')!;
    expect(aisha.hasRecordedActivity).toBe(false);
    expect(aisha.completed).toHaveLength(0);
    expect(aisha.progress).toHaveLength(0);
    expect(aisha.blockedTasks.map((task) => task.workItemKey)).toEqual(['AUTH-105']);
    expect(aisha.pendingResponsibilities.length).toBeGreaterThan(0);
    expect(aisha.outcomes).toHaveLength(0);
  });

  it('marks contributions and links as coming from Demo Data', () => {
    const data = buildDashboardData(demo(), createDashboardQuery(D, 7));
    expect(data.isDemoData).toBe(true);
    expect(data.source.label).toBe('Demo Data');
    expect(data.snapshotWarnings.some((warning) => warning.code === 'demo_data')).toBe(true);
    const completed = data.employees.flatMap((entry) => entry.completed);
    expect(completed.length).toBeGreaterThan(0);
    for (const event of completed) {
      expect(event.evidence.sourceUrl).toContain('https://demo.atlassian.net/browse/');
      expect(event.evidence.sourceRecordId).toBe(event.workItemKey);
    }
  });
});
