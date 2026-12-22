import type { ApprovalRecord } from '../contracts/approval';
import type { ChangeRequest } from '../contracts/baseline';
import type { AcceptanceCriterion, Requirement } from '../contracts/requirement';
import type { SourceRef } from '../contracts/source';
import { KICKOFF_LOOM, SOW_DOC, manualRef } from './documents';
import { MOCK_PROJECT } from './project';

export const MOCK_REQUIREMENTS: Requirement[] = [
  {
    id: 'REQ-AUTH',
    projectId: MOCK_PROJECT.id,
    title: 'Secure client sign-in',
    statement: 'Clients sign in to the portal with email and password, or with Google.',
    source: SOW_DOC,
    extraction: { method: 'rule', extractedAt: '2026-11-06T09:00:00.000Z', extractor: 'm4-rule-extractor-v1' },
  },
  {
    id: 'REQ-UPLOAD',
    projectId: MOCK_PROJECT.id,
    title: 'Client document upload',
    statement: 'Clients upload PDF documents up to 25 MB and see their upload progress.',
    source: SOW_DOC,
    extraction: { method: 'rule', extractedAt: '2026-11-06T09:00:00.000Z', extractor: 'm4-rule-extractor-v1' },
  },
  {
    id: 'REQ-WELCOME',
    projectId: MOCK_PROJECT.id,
    title: 'Automated welcome email',
    statement: 'The portal sends a welcome email after a client signs up.',
    source: SOW_DOC,
    extraction: { method: 'rule', extractedAt: '2026-11-06T09:00:00.000Z', extractor: 'm4-rule-extractor-v1' },
  },
  {
    id: 'REQ-REPORT',
    projectId: MOCK_PROJECT.id,
    title: 'Admin reporting dashboard',
    statement: 'Admins export a weekly CSV of active clients and filter clients by onboarding stage.',
    source: SOW_DOC,
    extraction: { method: 'rule', extractedAt: '2026-11-06T09:00:00.000Z', extractor: 'm4-rule-extractor-v1' },
  },
  {
    id: 'REQ-AUDIT',
    projectId: MOCK_PROJECT.id,
    title: 'Audit trail for document uploads',
    statement: 'Every document upload is recorded in an audit log.',
    source: SOW_DOC,
    extraction: { method: 'rule', extractedAt: '2026-11-06T09:00:00.000Z', extractor: 'm4-rule-extractor-v1' },
  },
  {
    // Candidate only: raised on the kickoff call and never approved.
    id: 'REQ-SSO',
    projectId: MOCK_PROJECT.id,
    title: 'Single sign-on',
    statement: 'The client asked about single sign-on with SAML 2.0. This is not signed off.',
    source: KICKOFF_LOOM,
    extraction: { method: 'rule', extractedAt: '2026-11-06T09:05:00.000Z', extractor: 'm4-rule-extractor-v1' },
  },
];

export const MOCK_CRITERIA: AcceptanceCriterion[] = [
  {
    id: 'AC-AUTH-1',
    requirementId: 'REQ-AUTH',
    text: 'Email and password login',
    kind: 'security',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    id: 'AC-AUTH-2',
    requirementId: 'REQ-AUTH',
    text: 'Google login',
    kind: 'security',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    id: 'AC-AUTH-3',
    requirementId: 'REQ-AUTH',
    text: 'Password reset by email',
    kind: 'security',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    // Rejected by the client product owner: never enters a baseline.
    id: 'AC-AUTH-5',
    requirementId: 'REQ-AUTH',
    text: 'Two-factor login by SMS',
    kind: 'security',
    source: manualRef('2026-11-06T09:30:00.000Z', 'Draft note from solution workshop'),
    createdAt: '2026-11-06T09:30:00.000Z',
  },
  {
    id: 'AC-UPLOAD-1',
    requirementId: 'REQ-UPLOAD',
    text: 'Upload PDF documents up to 25 MB',
    kind: 'functional',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    id: 'AC-UPLOAD-2',
    requirementId: 'REQ-UPLOAD',
    text: 'Show upload progress to the user',
    kind: 'functional',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    id: 'AC-WELCOME-1',
    requirementId: 'REQ-WELCOME',
    text: 'Send a welcome email after signup',
    kind: 'functional',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    id: 'AC-REPORT-1',
    requirementId: 'REQ-REPORT',
    text: 'Weekly CSV export of active clients',
    kind: 'functional',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    id: 'AC-REPORT-2',
    requirementId: 'REQ-REPORT',
    text: 'Filter clients by onboarding stage',
    kind: 'functional',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    id: 'AC-AUDIT-1',
    requirementId: 'REQ-AUDIT',
    text: 'Record every document upload in an audit log',
    kind: 'security',
    source: SOW_DOC,
    createdAt: '2026-11-06T09:00:00.000Z',
  },
  {
    // Candidate only: no approval record exists for this criterion.
    id: 'AC-SSO-1',
    requirementId: 'REQ-SSO',
    text: 'Single sign-on with SAML 2.0',
    kind: 'security',
    source: KICKOFF_LOOM,
    createdAt: '2026-11-06T09:05:00.000Z',
  },
];

const PRIYA = { id: 'acc-priya-sharma', displayName: 'Priya Sharma (Client Product Owner)' };
const DANIEL = { id: 'acc-daniel-okafor', displayName: 'Daniel Okafor (Client Sponsor)' };

/** Source of the approved change request: the client call on 25 Nov. */
const CLIENT_CALL_25_NOV: SourceRef = {
  evidenceId: 'EV-MTG-02',
  source: 'meeting',
  sourceId: 'loom-9115',
  title: 'Client call — scope change (25 Nov)',
  url: 'https://www.loom.com/share/example-scope-change-25nov',
  recordedAt: '2026-11-25T11:00:00.000Z',
};

export const MOCK_CHANGE_REQUESTS: ChangeRequest[] = [
  {
    id: 'CHG-01',
    projectId: MOCK_PROJECT.id,
    criterionId: 'AC-REPORT-2',
    kind: 'defer',
    description: 'Client agreed to defer "Filter clients by onboarding stage" to phase 2.',
    proposedText: null,
    source: CLIENT_CALL_25_NOV,
    requestedBy: 'Priya Sharma (Client Product Owner)',
    requestedAt: '2026-11-25T11:00:00.000Z',
    approvalId: 'APR-CHG-01',
  },
  {
    // Proposal only: no approval yet, so it cannot justify a deviation.
    id: 'CHG-02',
    projectId: MOCK_PROJECT.id,
    criterionId: 'AC-WELCOME-1',
    kind: 'defer',
    description: 'Engineering proposed moving the welcome email to phase 2. Client has not answered.',
    proposedText: null,
    source: {
      evidenceId: 'EV-JIRA-106',
      source: 'jira',
      sourceId: 'ONB-106',
      title: 'Welcome email',
      url: 'https://example.atlassian.net/browse/ONB-106',
      recordedAt: '2026-12-01T09:00:00.000Z',
    },
    requestedBy: 'Maya Chen (Delivery Lead)',
    requestedAt: '2026-12-01T09:05:00.000Z',
    approvalId: null,
  },
];

export const MOCK_APPROVALS: ApprovalRecord[] = [
  // Requirement approvals.
  { id: 'APR-REQ-AUTH', projectId: MOCK_PROJECT.id, targetType: 'requirement', targetId: 'REQ-AUTH', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:00:00.000Z' },
  { id: 'APR-REQ-UPLOAD', projectId: MOCK_PROJECT.id, targetType: 'requirement', targetId: 'REQ-UPLOAD', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:05:00.000Z' },
  { id: 'APR-REQ-WELCOME', projectId: MOCK_PROJECT.id, targetType: 'requirement', targetId: 'REQ-WELCOME', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:10:00.000Z' },
  { id: 'APR-REQ-REPORT', projectId: MOCK_PROJECT.id, targetType: 'requirement', targetId: 'REQ-REPORT', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:15:00.000Z' },
  { id: 'APR-REQ-AUDIT', projectId: MOCK_PROJECT.id, targetType: 'requirement', targetId: 'REQ-AUDIT', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:20:00.000Z' },
  // Criterion approvals.
  { id: 'APR-AC-AUTH-1', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-AUTH-1', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:30:00.000Z' },
  { id: 'APR-AC-AUTH-2', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-AUTH-2', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:32:00.000Z' },
  { id: 'APR-AC-AUTH-3', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-AUTH-3', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:34:00.000Z' },
  { id: 'APR-AC-AUTH-5', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-AUTH-5', decision: 'rejected', approver: PRIYA, decidedAt: '2026-11-06T10:40:00.000Z', note: 'SMS two-factor is not in the signed SOW. Out of scope for the MVP.' },
  { id: 'APR-AC-UPLOAD-1', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-UPLOAD-1', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:50:00.000Z' },
  { id: 'APR-AC-UPLOAD-2', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-UPLOAD-2', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T10:52:00.000Z' },
  { id: 'APR-AC-WELCOME-1', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-WELCOME-1', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T11:00:00.000Z' },
  { id: 'APR-AC-REPORT-1', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-REPORT-1', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T11:05:00.000Z' },
  { id: 'APR-AC-REPORT-2', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-REPORT-2', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T11:10:00.000Z' },
  { id: 'APR-AC-AUDIT-1', projectId: MOCK_PROJECT.id, targetType: 'criterion', targetId: 'AC-AUDIT-1', decision: 'approved', approver: PRIYA, decidedAt: '2026-11-06T11:15:00.000Z' },
  // Change approval.
  { id: 'APR-CHG-01', projectId: MOCK_PROJECT.id, targetType: 'change', targetId: 'CHG-01', decision: 'approved', approver: DANIEL, decidedAt: '2026-11-26T09:00:00.000Z', note: 'Confirmed on the 25 Nov call: onboarding stage filter moves to phase 2.' },
];
