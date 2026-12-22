import { driftDetector } from '../../../modules/project-drift/src/index';
import { approvedCriteriaFromDrafts, createApprovalRecords } from '../../../modules/project-drift/src/extraction/approval-gate';
import type {
  ApprovalRecord, BaselineVersion, ChangeRequest, DocumentationRef, DriftReport, EvidenceItem, Requirement, RequirementDraft,
} from '../../../modules/project-drift/src/index';
import { confluenceEvidence, jiraEvidence, meetingEvidence } from './evidence';
import type { Http } from './http';
import type { JiraSearch } from './ports';
import type { createPersonalService } from './personal-service';
import type { Store } from './store';
import type { ProjectConfig } from '../shared/models';

interface DriftState {
  drafts: RequirementDraft[];
  approvals: ApprovalRecord[];
  baselines: BaselineVersion[];
  changeRequests: ChangeRequest[];
  requirementTitles: Record<string, string>;
  /** Approved requirement records, in the shape the workspace's drift page reads. */
  requirements: Requirement[];
  /** Evidence ChronoSync recorded itself (status reports). Live Jira and Confluence evidence is fetched fresh. */
  evidence: EvidenceItem[];
}
const key = (p: string) => `drift:${p}`;
const empty = (): DriftState => ({ drafts: [], approvals: [], baselines: [], changeRequests: [], requirementTitles: {}, requirements: [], evidence: [] });

/**
 * Member 4's engine, fed by live evidence. A person must approve requirements before they
 * become the baseline: the engine never approves anything by itself.
 */
export function createDriftService(deps: {
  store: Store; http: Http; search: JiraSearch; siteUrl: string; now: () => string;
  personal: Pick<ReturnType<typeof createPersonalService>, 'meetings'>;
  getConfig: (projectKey: string) => Promise<ProjectConfig | undefined>;
}) {
  const load = async (p: string): Promise<DriftState> => ({ ...empty(), ...((await deps.store.get<DriftState>(key(p))) ?? {}) });

  return {
    /** The stored record, for the workspace API. */
    load,
    save: (projectKey: string, next: DriftState) => deps.store.set(key(projectKey), next),
    /** Live evidence from Jira, Confluence and captured meetings, for the drift page. */
    async liveEvidence(projectKey: string): Promise<EvidenceItem[]> {
      const at = deps.now();
      const config = await deps.getConfig(projectKey);
      const out = await jiraEvidence(deps.search, deps.siteUrl, projectKey, at);
      const meetings = await deps.personal.meetings(projectKey);
      if (meetings.length) out.push(...meetingEvidence(meetings, deps.siteUrl, projectKey, at));
      if (config?.confluenceSpaceKey) out.push(...(await confluenceEvidence(deps.http, deps.siteUrl, projectKey, config.confluenceSpaceKey, at)));
      return out;
    },
    async state(projectKey: string) {
      const s = await load(projectKey);
      const latest = s.baselines[s.baselines.length - 1] ?? null;
      return {
        drafts: s.drafts.map((d) => ({
          requirementId: d.requirement.id, title: d.requirement.title,
          criteria: d.criteria.map((c) => ({ id: c.id, text: c.text })),
        })),
        baselineVersion: latest?.version ?? null,
        criteriaCount: latest?.entries.length ?? 0,
      };
    },

    /** Step 1: propose requirements from text. Nothing is baselined yet. */
    async propose(input: { projectKey: string; title: string; text: string; source?: { kind: 'confluence' | 'manual'; refId: string; url: string | null } }) {
      if (input.text.trim().length < 20) throw new Error('Paste the client requirements first.');
      const at = deps.now();
      const source: DocumentationRef = {
        kind: input.source?.kind ?? 'manual', refId: input.source?.refId ?? 'manual', title: input.title || 'Client requirements',
        url: input.source?.url ?? null, recordedAt: at,
      };
      const drafts = await driftDetector.extractRequirements({
        projectId: input.projectKey, extractedAt: at, extractor: 'rule',
        documents: [{ id: source.refId, projectId: input.projectKey, title: source.title, text: input.text, source }],
      });
      if (drafts.length === 0) {
        throw new Error('No requirements were found. The extractor reads numbered headings with bullets underneath (for example "2.1 Secure sign-in" followed by "- Users can log in with email"), or lines such as "The client asked about Google login".');
      }
      const s = await load(input.projectKey);
      await deps.store.set(key(input.projectKey), { ...s, drafts });
      return this.state(input.projectKey);
    },

    /** Step 2: a person approves the proposals. This creates the baseline version. */
    async approve(input: { projectKey: string; approver: { id: string; displayName: string } }) {
      const s = await load(input.projectKey);
      if (s.drafts.length === 0) throw new Error('There are no proposed requirements to approve.');
      const at = deps.now();
      const approvals = s.drafts.flatMap((draft) => createApprovalRecords({
        projectId: input.projectKey, draft, criterionIds: draft.criteria.map((c) => c.id),
        approver: input.approver, decidedAt: at, decision: 'approved',
      }));
      const all = [...s.approvals, ...approvals];
      const criteria = approvedCriteriaFromDrafts(s.drafts, all);
      const baseline = await driftDetector.createBaselineVersion({
        projectId: input.projectKey, createdBy: input.approver.id, createdAt: at,
        requirements: s.drafts.map((d) => d.requirement), criteria, approvals: all,
        previousBaseline: s.baselines[s.baselines.length - 1] ?? null,
      });
      await deps.store.set(key(input.projectKey), {
        ...s, drafts: [], approvals: all, baselines: [...s.baselines, baseline],
        requirements: [...s.requirements, ...s.drafts.map((d) => d.requirement)],
        requirementTitles: { ...s.requirementTitles, ...Object.fromEntries(s.drafts.map((d) => [d.requirement.id, d.requirement.title])) },
      });
      return this.state(input.projectKey);
    },

    /** Judge the latest baseline against evidence from Jira, Confluence and captured meetings. */
    async evaluate(projectKey: string): Promise<{ report: DriftReport | null; requirementTitles: Record<string, string>; evidenceSources: string[]; notConnected: string[] }> {
      const s = await load(projectKey);
      const baseline = s.baselines[s.baselines.length - 1];
      const notConnected = ['Bitbucket', 'Automated tests'];
      if (!baseline) return { report: null, requirementTitles: {}, evidenceSources: [], notConnected };
      const at = deps.now();
      const config = await deps.getConfig(projectKey);
      const sources: string[] = ['Jira'];
      const evidence = await jiraEvidence(deps.search, deps.siteUrl, projectKey, at);
      const meetings = await deps.personal.meetings(projectKey);
      if (meetings.length) { sources.push('Meetings'); evidence.push(...meetingEvidence(meetings, deps.siteUrl, projectKey, at)); }
      if (config?.confluenceSpaceKey) {
        sources.push('Confluence');
        const exclude = baseline.entries[0]?.source.kind === 'confluence' ? baseline.entries[0].source.refId : undefined;
        evidence.push(...(await confluenceEvidence(deps.http, deps.siteUrl, projectKey, config.confluenceSpaceKey, at, exclude)));
      } else notConnected.unshift('Confluence (set a space key in project settings)');
      const report = await driftDetector.evaluateBaseline({
        baseline, evidence, changeRequests: s.changeRequests, approvals: s.approvals, evaluatedAt: at,
      });
      return { report, requirementTitles: s.requirementTitles, evidenceSources: sources, notConnected };
    },
  };
}
