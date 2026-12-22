import type { ApprovalRecord } from '../contracts/approval';
import type { BaselineVersion, ChangeRequest } from '../contracts/baseline';
import type { RequirementDocument } from '../contracts/extraction';
import type { EvidenceItem } from '../contracts/evidence';
import type { AcceptanceCriterion, Requirement } from '../contracts/requirement';
import { MOCK_BASELINES } from './baselines';
import { MOCK_DOCUMENTS } from './documents';
import { MOCK_EVIDENCE } from './evidence';
import { MOCK_PROJECT } from './project';
import { MOCK_APPROVALS, MOCK_CHANGE_REQUESTS, MOCK_CRITERIA, MOCK_REQUIREMENTS } from './requirements';

export { MOCK_PROJECT, MOCK_RETRIEVED_AT } from './project';
export { KICKOFF_LOOM, MOCK_DOCUMENTS, SOW_DOC, manualRef } from './documents';
export { MOCK_APPROVALS, MOCK_CHANGE_REQUESTS, MOCK_CRITERIA, MOCK_REQUIREMENTS } from './requirements';
export { MOCK_BASELINES } from './baselines';
export { MOCK_EVIDENCE } from './evidence';

/** Everything the engine needs to run on the mock Northwind project. */
export interface DriftMockDataset {
  project: typeof MOCK_PROJECT;
  documents: RequirementDocument[];
  requirements: Requirement[];
  criteria: AcceptanceCriterion[];
  approvals: ApprovalRecord[];
  changeRequests: ChangeRequest[];
  baselines: BaselineVersion[];
  evidence: EvidenceItem[];
}

export const MOCK_DATASET: DriftMockDataset = {
  project: MOCK_PROJECT,
  documents: MOCK_DOCUMENTS,
  requirements: MOCK_REQUIREMENTS,
  criteria: MOCK_CRITERIA,
  approvals: MOCK_APPROVALS,
  changeRequests: MOCK_CHANGE_REQUESTS,
  baselines: MOCK_BASELINES,
  evidence: MOCK_EVIDENCE,
};
