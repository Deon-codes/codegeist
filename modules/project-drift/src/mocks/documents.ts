import type { DocumentationRef } from '../contracts/source';
import type { RequirementDocument } from '../contracts/extraction';
import { MOCK_PROJECT } from './project';

/** Signed statement of work stored in Confluence. */
export const SOW_DOC: DocumentationRef = {
  kind: 'confluence',
  refId: 'conf-8801',
  title: 'Northwind SOW v1.0 — Client Onboarding Portal',
  url: 'https://example.atlassian.net/wiki/spaces/ONB/pages/8801',
  recordedAt: '2026-11-03T10:00:00.000Z',
};

/** Kickoff call transcript stored in Loom. */
export const KICKOFF_LOOM: DocumentationRef = {
  kind: 'loom',
  refId: 'loom-4471',
  title: 'Northwind kickoff — requirements walkthrough (transcript)',
  url: 'https://www.loom.com/share/example-northwind-kickoff',
  recordedAt: '2026-11-05T15:20:00.000Z',
};

/** Typed-in manual source. Manual entries have no URL. */
export function manualRef(recordedAt: string, title = 'Manual entry (Member 4)'): DocumentationRef {
  return { kind: 'manual', refId: 'manual-member4', title, url: null, recordedAt };
}

export const MOCK_DOCUMENTS: RequirementDocument[] = [
  {
    id: 'doc-sow',
    projectId: MOCK_PROJECT.id,
    title: SOW_DOC.title,
    source: SOW_DOC,
    text: [
      '2.1 Secure client sign-in',
      '- Clients sign in with email and password.',
      '- Clients can also sign in with Google.',
      '- Clients can reset their password by email.',
      '2.2 Client document upload',
      '- Clients upload PDF documents up to 25 MB.',
      '- The portal shows upload progress to the user.',
      '2.3 Automated welcome email',
      '- The portal sends a welcome email after signup.',
      '2.4 Admin reporting dashboard',
      '- Admins export a weekly CSV of active clients.',
      '- Admins filter clients by onboarding stage.',
      '2.5 Audit trail',
      '- Every document upload is recorded in an audit log.',
    ].join('\n'),
  },
  {
    id: 'doc-kickoff',
    projectId: MOCK_PROJECT.id,
    title: KICKOFF_LOOM.title,
    source: KICKOFF_LOOM,
    text: [
      'Daniel Okafor: The client also asked about single sign-on with SAML 2.0.',
      'Priya Sharma: We can look at SAML after the MVP. It is not signed off yet.',
      'Maya Chen: Email login and Google login are both part of the signed scope.',
    ].join('\n'),
  },
];
