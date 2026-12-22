import type { BaselineDashboardData } from '../../../project-drift/src/dashboard/mock-report';
import type { Tone } from '../components/ui';
import { RISK } from '../components/ui';
import { buildAlerts } from '../engine/alerts';
import type { Entry } from '../services/workspace';
import type { LeadProject } from './lead';
import { linkTo } from './navigation';

export interface ActionAlert { id: string; tone: Tone; title: string; detail: string; href: string; projectId: string }

/** Late projects, blockers, questions, missing forecasts and drift: the items a lead has to act on. */
export function actionAlerts(entries: Entry[], drift: BaselineDashboardData[], projects: LeadProject[] = []): ActionAlert[] {
  const urgency: Tone[] = ['critical', 'bad', 'warning'];
  const deadline = entries.flatMap(({ snapshot, forecast }) =>
    buildAlerts(snapshot, forecast)
      .filter((a) => /:(project-late|blocker|proposed-deadline|no-forecast)\b/.test(a.alertId))
      .map((a): ActionAlert => ({
        id: a.alertId, tone: RISK[a.level].tone, title: a.title, detail: a.message, projectId: snapshot.projectId,
        href: linkTo('deadline', a.alertId.includes(':project-late') ? 'root-cause-analysis' : 'risk-register'),
      })));
  const drifted = drift.flatMap((d) => d.report.findings).filter((f) => f.verdict === 'Drift').map((f): ActionAlert => ({
    id: f.id, tone: 'bad', title: `${f.criterionText} has drifted from the agreed scope`, detail: f.rationale, projectId: f.projectId, href: linkTo('drift'),
  }));
  const questions = projects.flatMap((p) => p.assignments.filter((a) => a.confirmationStatus === 'clarification').map((a): ActionAlert => {
    const task = p.tasks.find((t) => t.taskId === a.taskId);
    return {
      id: `${p.projectId}:question:${a.taskId}`, tone: 'warning', title: `${p.people.find((x) => x.personId === a.assigneeId)?.name ?? 'The owner'} asks about ${task?.key} ${task?.title}`,
      detail: 'Talk to them, then update the owner, date or priority. They are asked to confirm again.', projectId: p.projectId, href: linkTo('team'),
    };
  }));
  return [...deadline, ...drifted, ...questions].sort((a, b) => urgency.indexOf(a.tone) - urgency.indexOf(b.tone));
}
