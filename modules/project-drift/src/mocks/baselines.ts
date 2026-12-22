import type { BaselineEntry, BaselineVersion } from '../contracts/baseline';
import { SOW_DOC } from './documents';
import { MOCK_PROJECT } from './project';

function entry(
  criterionId: string,
  requirementId: string,
  text: string,
  approvalId: string,
): BaselineEntry {
  return { criterionId, requirementId, text, approvalId, source: SOW_DOC };
}

/** Version 1: the signed scope, created after the client approved each criterion. */
const V1_ENTRIES: BaselineEntry[] = [
  entry('AC-AUTH-1', 'REQ-AUTH', 'Email and password login', 'APR-AC-AUTH-1'),
  entry('AC-AUTH-2', 'REQ-AUTH', 'Google login', 'APR-AC-AUTH-2'),
  entry('AC-AUTH-3', 'REQ-AUTH', 'Password reset by email', 'APR-AC-AUTH-3'),
  entry('AC-UPLOAD-1', 'REQ-UPLOAD', 'Upload PDF documents up to 25 MB', 'APR-AC-UPLOAD-1'),
  entry('AC-UPLOAD-2', 'REQ-UPLOAD', 'Show upload progress to the user', 'APR-AC-UPLOAD-2'),
  entry('AC-WELCOME-1', 'REQ-WELCOME', 'Send a welcome email after signup', 'APR-AC-WELCOME-1'),
  entry('AC-REPORT-1', 'REQ-REPORT', 'Weekly CSV export of active clients', 'APR-AC-REPORT-1'),
  entry('AC-REPORT-2', 'REQ-REPORT', 'Filter clients by onboarding stage', 'APR-AC-REPORT-2'),
  entry('AC-AUDIT-1', 'REQ-AUDIT', 'Record every document upload in an audit log', 'APR-AC-AUDIT-1'),
];

/**
 * Version 2: created after CHG-01 was approved. AC-REPORT-2 was deferred to
 * phase 2 with client approval, so it is no longer an active commitment.
 */
const V2_ENTRIES: BaselineEntry[] = V1_ENTRIES.filter((e) => e.criterionId !== 'AC-REPORT-2');

export const MOCK_BASELINES: BaselineVersion[] = [
  {
    projectId: MOCK_PROJECT.id,
    version: 1,
    previousVersion: null,
    createdAt: '2026-11-06T12:00:00.000Z',
    createdBy: 'Maya Chen (Delivery Lead)',
    cause: 'initial',
    changeRequestId: null,
    entries: V1_ENTRIES,
  },
  {
    projectId: MOCK_PROJECT.id,
    version: 2,
    previousVersion: 1,
    createdAt: '2026-11-26T10:00:00.000Z',
    createdBy: 'Maya Chen (Delivery Lead)',
    cause: 'approved_change',
    changeRequestId: 'CHG-01',
    entries: V2_ENTRIES,
  },
];
