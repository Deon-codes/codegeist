import { createSnapshotSource, type SnapshotSource } from '../adapters/ports';
import type { Blocker, DeadlineRecord, Dependency, Milestone, Person, ProjectSnapshot, Task, WorkCalendar } from '../types/project';
import type { Commitment, Contribution, SourceRef } from '../types/shared';

/**
 * Invented demo data, and the one source for every page of the workspace:
 * serverSeed.ts loads it into the server, which every page reads.
 * The Northwind project reuses Member 4's mock project ID, issue keys and
 * people, so forecasts and drift findings describe one story.
 * The date is fixed so the demo gives the same numbers on any day.
 */
export const DEMO_AS_OF = '2026-12-22';
const CALENDAR: WorkCalendar = { workingWeekdays: [1, 2, 3, 4, 5], holidays: ['2026-12-25', '2027-01-01'] };
export const DEMO_SITE = 'https://example.atlassian.net';
const SITE = DEMO_SITE;

const jira = (key: string, title: string, recordedAt: string): SourceRef => ({
  evidenceId: `jira:${key}`, source: 'jira', sourceId: key, title: `${key} ${title}`, url: `${SITE}/browse/${key}`, recordedAt,
});
const page = (id: string, title: string, recordedAt: string): SourceRef => ({
  evidenceId: `confluence:${id}`, source: 'confluence', sourceId: id, title, url: `${SITE}/wiki/spaces/DEMO/pages/${id}`, recordedAt,
});

type TaskInput = Partial<Task> & Pick<Task, 'key' | 'title' | 'status' | 'team'>;
function task(input: TaskInput): Task {
  const updatedAt = input.updatedAt ?? '2026-12-18T16:00:00.000Z';
  return {
    taskId: input.key, assigneeIds: [], estimateHours: null, remainingHours: null, spentHours: null, progressPercent: null,
    plannedStart: null, plannedFinish: null, actualStart: null, actualFinish: null, ...input,
    updatedAt, source: jira(input.key, input.title, updatedAt),
  };
}
const link = (from: string, to: string, type: Dependency['type'], reason: string): Dependency => ({
  dependencyId: `${from}->${to}`, from, to, type, reason, source: jira(to, type === 'hard' ? `is blocked by ${from}` : `preferably follows ${from}`, '2026-12-04T09:00:00.000Z'),
});
const person = (personId: string, name: string, team: string): Person => ({ personId, name, team, hoursPerDay: 8 });
const approved = (date: string, recordedAt: string, approvedBy: string, reason: string, source: SourceRef): DeadlineRecord => ({
  date, recordedAt, approved: true, approvedBy, reason, source,
});

/** Work agreed in a meeting that is not a Jira issue. */
const promise = (
  commitmentId: string, projectId: string, assigneeId: string, title: string, dueDate: string, priority: Commitment['priority'],
  sourceReference: string, confirmationStatus: Commitment['confirmationStatus'], updatedAt: string,
): Commitment => ({
  commitmentId, projectId, jiraIssueKey: null, assigneeId, title, description: `Action: ${title}`, dueDate, priority, status: 'open', sourceReference, confirmationStatus, updatedAt,
});

interface ProjectInput {
  projectId: string; key: string; name: string; client: string; managerId: string; people: Person[]; tasks: Task[];
  dependencies: Dependency[]; milestones: Milestone[]; deadlines: DeadlineRecord[];
  blockers?: Blocker[]; commitments?: Commitment[]; contributions?: Contribution[];
}
const project = (input: ProjectInput): ProjectSnapshot => ({
  asOf: DEMO_AS_OF, isDemo: true, calendar: CALENDAR, blockers: [], commitments: [], contributions: [], ...input,
});

const NORTHWIND = 'proj-onboarding-portal';
const northwind = project({
  projectId: NORTHWIND,
  key: 'ONB',
  name: 'Client Onboarding Portal',
  client: 'Northwind',
  managerId: 'maya',
  people: [
    person('maya', 'Maya Chen', 'Delivery'),
    person('sam', 'Sam Okoye', 'Backend'),
    person('lena', 'Lena Fischer', 'Backend'),
    person('arjun', 'Arjun Mehta', 'Frontend'),
    person('mia', 'Mia Torres', 'Frontend'),
    person('noor', 'Noor Haddad', 'QA'),
    person('tom', 'Tom Reyes', 'QA'),
  ],
  tasks: [
    task({ key: 'ONB-101', title: 'Email login: backend and UI', status: 'done', team: 'Backend', assigneeIds: ['sam'], estimateHours: 40, spentHours: 40, plannedStart: '2026-11-12', plannedFinish: '2026-11-18', actualStart: '2026-11-12', actualFinish: '2026-11-18' }),
    task({ key: 'ONB-102', title: 'Google login', status: 'deferred', team: 'Backend', estimateHours: 24 }),
    task({ key: 'ONB-103', title: 'Password reset by email', status: 'done', team: 'Backend', assigneeIds: ['sam'], estimateHours: 8, spentHours: 8, plannedStart: '2026-11-19', plannedFinish: '2026-11-19', actualStart: '2026-11-19', actualFinish: '2026-11-19' }),
    task({ key: 'ONB-104', title: 'Document upload: PDF up to 25 MB', status: 'done', team: 'Backend', assigneeIds: ['lena'], estimateHours: 24, spentHours: 24, plannedStart: '2026-11-18', plannedFinish: '2026-11-20', actualStart: '2026-11-18', actualFinish: '2026-11-20' }),
    task({ key: 'ONB-105', title: 'Upload progress indicator', status: 'in_progress', team: 'Frontend', assigneeIds: ['mia'], estimateHours: 16, remainingHours: 8, plannedStart: '2026-12-18', plannedFinish: '2026-12-21', actualStart: '2026-12-18' }),
    task({ key: 'ONB-106', title: 'Welcome email', status: 'todo', team: 'Backend', assigneeIds: ['lena'], estimateHours: 16, plannedStart: '2026-12-22', plannedFinish: '2026-12-24' }),
    task({ key: 'ONB-107', title: 'Weekly CSV export of active clients', status: 'done', team: 'Frontend', assigneeIds: ['mia'], estimateHours: 16, spentHours: 16, plannedStart: '2026-11-26', plannedFinish: '2026-11-27', actualStart: '2026-11-26', actualFinish: '2026-11-27' }),
    task({ key: 'ONB-108', title: 'Onboarding stage filter', status: 'deferred', team: 'Frontend', estimateHours: 16 }),
    task({ key: 'ONB-109', title: 'Audit log for uploads', status: 'in_progress', team: 'Backend', assigneeIds: ['lena'], estimateHours: 24, remainingHours: 4, plannedStart: '2026-12-17', plannedFinish: '2026-12-22', actualStart: '2026-12-17' }),
    // Nobody asked for this one, so it belongs to no milestone. Drift Intelligence reports it.
    task({ key: 'ONB-110', title: 'Slack notification on new client signup', status: 'done', team: 'Frontend', assigneeIds: ['arjun'], estimateHours: 8, spentHours: 8, plannedStart: '2026-11-23', plannedFinish: '2026-11-23', actualStart: '2026-11-23', actualFinish: '2026-11-23' }),
    task({ key: 'ONB-120', title: 'Authentication API', status: 'in_progress', team: 'Backend', assigneeIds: ['sam'], estimateHours: 80, remainingHours: 44, plannedStart: '2026-12-07', plannedFinish: '2026-12-18', actualStart: '2026-12-08' }),
    task({ key: 'ONB-121', title: 'Authentication screens', status: 'done', team: 'Frontend', assigneeIds: ['arjun'], estimateHours: 40, spentHours: 40, plannedStart: '2026-12-14', plannedFinish: '2026-12-18', actualStart: '2026-12-14', actualFinish: '2026-12-18' }),
    task({ key: 'ONB-122', title: 'Connect screens to authentication API', status: 'todo', team: 'Frontend', assigneeIds: ['arjun'], estimateHours: 24, plannedStart: '2026-12-21', plannedFinish: '2026-12-23' }),
    task({ key: 'ONB-123', title: 'Security testing of authentication', status: 'todo', team: 'QA', assigneeIds: ['noor'], estimateHours: 24, plannedStart: '2026-12-24', plannedFinish: '2026-12-29' }),
    task({ key: 'ONB-124', title: 'End-to-end regression test', status: 'todo', team: 'QA', assigneeIds: ['tom'], estimateHours: 8, plannedStart: '2026-12-24', plannedFinish: '2026-12-24' }),
  ],
  dependencies: [
    link('ONB-120', 'ONB-122', 'hard', 'The screens call the finished API.'),
    link('ONB-121', 'ONB-122', 'hard', 'The screens must exist before they are connected.'),
    link('ONB-120', 'ONB-123', 'hard', 'Security tests need the finished API.'),
    link('ONB-122', 'ONB-123', 'soft', 'Security tests call the API directly, so they do not need the connected screens.'),
    link('ONB-122', 'ONB-124', 'hard', 'The regression test covers the connected flow.'),
    link('ONB-105', 'ONB-124', 'hard', 'The regression test includes document upload.'),
  ],
  blockers: [{
    blockerId: 'BLK-106', taskId: 'ONB-106', description: 'The client has not decided whether the welcome email moves to phase 2.',
    ownerName: 'Priya Sharma', expectedResolution: null, resolved: false, source: jira('ONB-106', 'Welcome email', '2026-12-01T09:00:00.000Z'),
  }],
  milestones: [
    { milestoneId: 'auth', name: 'Authentication ready', committedDate: '2026-12-29', taskIds: ['ONB-120', 'ONB-121', 'ONB-122', 'ONB-123'] },
    { milestoneId: 'uploads', name: 'Document handling', committedDate: '2026-12-28', taskIds: ['ONB-104', 'ONB-105', 'ONB-109'] },
    { milestoneId: 'golive', name: 'Client go-live', committedDate: '2026-12-30', taskIds: ['ONB-101', 'ONB-103', 'ONB-105', 'ONB-106', 'ONB-107', 'ONB-109', 'ONB-120', 'ONB-121', 'ONB-122', 'ONB-123', 'ONB-124'] },
  ],
  deadlines: [approved('2026-12-30', '2026-11-06T10:00:00.000Z', 'Priya Sharma', 'Date in the signed statement of work.', page('8801', 'Statement of work', '2026-11-06T10:00:00.000Z'))],
  commitments: [
    { commitmentId: 'M-31:2', projectId: NORTHWIND, jiraIssueKey: 'ONB-120', assigneeId: 'sam', title: 'Finish the authentication API', description: 'Action: Finish the authentication API', dueDate: '2026-12-23', priority: 'critical', status: 'open', sourceReference: 'Standup, 21 Dec', confirmationStatus: 'confirmed', updatedAt: '2026-12-21T09:20:00.000Z' },
    promise('M-31:3', NORTHWIND, 'maya', 'Get a decision from Priya on the welcome email', '2026-12-22', 'high', 'Standup, 21 Dec', 'confirmed', '2026-12-21T09:20:00.000Z'),
    { commitmentId: 'M-31:4', projectId: NORTHWIND, jiraIssueKey: null, assigneeId: null, title: 'Prepare a client demo script', description: 'Action: Prepare a client demo script', dueDate: null, priority: null, status: 'open', sourceReference: 'Standup, 21 Dec', confirmationStatus: 'pending', updatedAt: '2026-12-21T09:20:00.000Z' },
  ],
  contributions: [
    { contributionId: 'C-201', projectId: NORTHWIND, employeeId: 'sam', jiraIssueKey: 'ONB-120', date: '2026-12-17', progressPercent: 45, remainingEffortHours: 44, completedWork: ['Login and logout endpoints'], blockers: ['Waiting for the session rules'], evidenceReferences: [`${SITE}/browse/ONB-120`] },
    { contributionId: 'C-214', projectId: NORTHWIND, employeeId: 'sam', jiraIssueKey: 'ONB-120', date: '2026-12-21', progressPercent: 60, remainingEffortHours: 32, completedWork: ['Session handling'], blockers: [], evidenceReferences: [`${SITE}/browse/ONB-120`] },
    { contributionId: 'C-215', projectId: NORTHWIND, employeeId: 'mia', jiraIssueKey: 'ONB-105', date: '2026-12-21', progressPercent: 50, remainingEffortHours: 8, completedWork: ['Progress bar component'], blockers: [], evidenceReferences: [`${SITE}/browse/ONB-105`] },
    { contributionId: 'C-216', projectId: NORTHWIND, employeeId: 'lena', jiraIssueKey: 'ONB-109', date: '2026-12-22', progressPercent: 83, remainingEffortHours: 4, completedWork: ['Code review comments answered'], blockers: [], evidenceReferences: [`${SITE}/browse/ONB-109`] },
  ],
});

const HARBOR = 'proj-billing-migration';
const harbor = project({
  projectId: HARBOR,
  key: 'HBR',
  name: 'Billing Migration',
  client: 'Harbor Logistics',
  managerId: 'ines',
  people: [
    person('ines', 'Ines Duarte', 'Delivery'),
    person('maya', 'Maya Chen', 'Delivery'),
    person('ravi', 'Ravi Nair', 'Data'),
    person('kofi', 'Kofi Mensah', 'Data'),
    person('elena', 'Elena Petrova', 'Payments'),
    person('omar', 'Omar Said', 'QA'),
  ],
  tasks: [
    task({ key: 'HBR-11', title: 'Ledger schema', status: 'done', team: 'Data', assigneeIds: ['kofi'], estimateHours: 24, spentHours: 24, plannedStart: '2026-12-07', plannedFinish: '2026-12-09', actualStart: '2026-12-07', actualFinish: '2026-12-09' }),
    task({ key: 'HBR-12', title: 'Import past invoices', status: 'in_progress', team: 'Data', assigneeIds: ['ravi'], estimateHours: 48, remainingHours: 24, plannedStart: '2026-12-11', plannedFinish: '2026-12-18', actualStart: '2026-12-14' }),
    task({ key: 'HBR-13', title: 'Tax rules', status: 'todo', team: 'Data', assigneeIds: ['ravi'], estimateHours: 40, plannedStart: '2026-12-15', plannedFinish: '2026-12-21' }),
    task({ key: 'HBR-14', title: 'Payment gateway connection', status: 'todo', team: 'Payments', assigneeIds: ['elena'], estimateHours: 24, plannedStart: '2026-12-17', plannedFinish: '2026-12-21' }),
    task({ key: 'HBR-15', title: 'Reconciliation testing', status: 'todo', team: 'QA', assigneeIds: ['omar'], estimateHours: 24, plannedStart: '2026-12-22', plannedFinish: '2026-12-24' }),
  ],
  dependencies: [
    link('HBR-11', 'HBR-12', 'hard', 'Invoices load into the ledger schema.'),
    link('HBR-12', 'HBR-15', 'hard', 'Reconciliation compares imported invoices.'),
    link('HBR-13', 'HBR-15', 'hard', 'Reconciliation checks the tax totals.'),
    link('HBR-14', 'HBR-15', 'hard', 'Reconciliation includes live payments.'),
  ],
  blockers: [{
    blockerId: 'BLK-14', taskId: 'HBR-14', description: 'The payment provider has not opened its test account.', ownerName: 'Elena Petrova',
    expectedResolution: '2026-12-29', resolved: false, source: jira('HBR-14', 'Payment gateway connection', '2026-12-17T10:00:00.000Z'),
  }],
  milestones: [
    { milestoneId: 'data', name: 'Data moved', committedDate: '2026-12-22', taskIds: ['HBR-11', 'HBR-12', 'HBR-13'] },
    { milestoneId: 'cutover', name: 'Billing cutover', committedDate: '2026-12-29', taskIds: ['HBR-12', 'HBR-13', 'HBR-14', 'HBR-15'] },
  ],
  deadlines: [
    approved('2026-12-18', '2026-11-16T09:00:00.000Z', 'Harbor steering group', 'Date in the project plan.', page('9101', 'Billing project plan', '2026-11-16T09:00:00.000Z')),
    approved('2026-12-29', '2026-12-09T14:00:00.000Z', 'Harbor steering group', 'Extended to include past invoices.', page('9120', 'Steering group notes, 9 Dec', '2026-12-09T14:00:00.000Z')),
    { date: '2027-01-05', recordedAt: '2026-12-21T15:00:00.000Z', approved: false, approvedBy: null, reason: 'Requested after the payment provider delay.', source: jira('HBR-1', 'Billing Migration release', '2026-12-21T15:00:00.000Z') },
  ],
  commitments: [
    promise('M-25:2', HARBOR, 'maya', 'Agree a new cutover date with the steering group', '2026-12-22', 'high', 'Steering group, 17 Dec', 'pending', '2026-12-21T15:00:00.000Z'),
    promise('M-30:3', HARBOR, 'elena', 'Ask the payment provider for a test account', '2026-12-23', 'high', 'Steering group, 21 Dec', 'confirmed', '2026-12-21T15:00:00.000Z'),
  ],
  contributions: [
    { contributionId: 'C-217', projectId: HARBOR, employeeId: 'ravi', jiraIssueKey: 'HBR-12', date: '2026-12-22', progressPercent: 50, remainingEffortHours: 24, completedWork: ['Invoices for 2024 imported'], blockers: [], evidenceReferences: [`${SITE}/browse/HBR-12`] },
  ],
});

const ATLAS = 'proj-mobile-refresh';
const atlas = project({
  projectId: ATLAS,
  key: 'ATL',
  name: 'Mobile App Refresh',
  client: 'Atlas Fitness',
  managerId: 'maya',
  people: [person('maya', 'Maya Chen', 'Delivery'), person('jo', 'Jo Lindqvist', 'Mobile'), person('dev', 'Dev Kapoor', 'Mobile'), person('ruth', 'Ruth Amadi', 'QA')],
  tasks: [
    task({ key: 'ATL-3', title: 'New navigation', status: 'done', team: 'Mobile', assigneeIds: ['jo'], estimateHours: 16, spentHours: 20, plannedStart: '2026-12-08', plannedFinish: '2026-12-10', actualStart: '2026-12-08', actualFinish: '2026-12-10' }),
    task({ key: 'ATL-4', title: 'Workout cards', status: 'done', team: 'Mobile', assigneeIds: ['dev'], estimateHours: 16, spentHours: 20, plannedStart: '2026-12-10', plannedFinish: '2026-12-14', actualStart: '2026-12-10', actualFinish: '2026-12-14' }),
    task({ key: 'ATL-5', title: 'Profile page', status: 'done', team: 'Mobile', assigneeIds: ['jo'], estimateHours: 24, spentHours: 30, plannedStart: '2026-12-14', plannedFinish: '2026-12-18', actualStart: '2026-12-14', actualFinish: '2026-12-18' }),
    task({ key: 'ATL-7', title: 'Offline sync', status: 'todo', team: 'Mobile', assigneeIds: ['jo'], estimateHours: 24, plannedStart: '2026-12-22', plannedFinish: '2026-12-29' }),
    task({ key: 'ATL-8', title: 'Release testing', status: 'todo', team: 'QA', assigneeIds: ['ruth'], estimateHours: 16, plannedStart: '2026-12-30', plannedFinish: '2027-01-05' }),
  ],
  dependencies: [link('ATL-5', 'ATL-7', 'hard', 'Sync stores profile data.'), link('ATL-7', 'ATL-8', 'hard', 'Testing covers offline use.')],
  milestones: [{ milestoneId: 'store', name: 'App store submission', committedDate: '2027-01-08', taskIds: ['ATL-3', 'ATL-4', 'ATL-5', 'ATL-7', 'ATL-8'] }],
  deadlines: [approved('2027-01-08', '2026-12-01T09:00:00.000Z', 'Atlas product team', 'Agreed release date.', page('9300', 'Release plan', '2026-12-01T09:00:00.000Z'))],
  commitments: [
    { ...promise('M-24:1', ATLAS, 'maya', 'Send the release plan to Atlas', '2026-12-18', 'medium', 'Design review, 15 Dec', 'confirmed', '2026-12-18T11:00:00.000Z'), status: 'completed' },
    promise('M-32:2', ATLAS, 'maya', 'Confirm the app store submission date', '2026-12-29', 'medium', 'Release planning, 22 Dec', 'confirmed', '2026-12-22T09:00:00.000Z'),
    promise('M-32:3', ATLAS, 'ruth', 'Share the offline sync test plan', '2026-12-29', 'medium', 'Release planning, 22 Dec', 'pending', '2026-12-22T09:00:00.000Z'),
  ],
});

const MERIDIAN = 'proj-data-portal';
const meridian = project({
  projectId: MERIDIAN,
  key: 'MER',
  name: 'Partner Data Portal',
  client: 'Meridian Health',
  managerId: 'ines',
  people: [person('ines', 'Ines Duarte', 'Delivery'), person('maya', 'Maya Chen', 'Delivery'), person('kofi', 'Kofi Mensah', 'Data')],
  tasks: [
    task({ key: 'MER-1', title: 'Data access rules', status: 'todo', team: 'Data', assigneeIds: ['kofi'], estimateHours: 16 }),
    task({ key: 'MER-2', title: 'Partner API', status: 'todo', team: 'Data' }),
    task({ key: 'MER-3', title: 'API documentation', status: 'todo', team: 'Data' }),
  ],
  dependencies: [
    link('MER-1', 'MER-2', 'hard', 'The API applies the access rules.'),
    link('MER-2', 'MER-3', 'hard', 'The documentation describes the API.'),
    link('MER-3', 'MER-2', 'hard', 'The API review needs the documentation.'),
  ],
  milestones: [{ milestoneId: 'pilot', name: 'Partner pilot', committedDate: '2027-01-29', taskIds: ['MER-1', 'MER-2', 'MER-3'] }],
  deadlines: [approved('2027-01-29', '2026-12-14T09:00:00.000Z', 'Meridian sponsor', 'Date in the pilot agreement.', page('9410', 'Pilot agreement', '2026-12-14T09:00:00.000Z'))],
  commitments: [
    promise('M-27:2', MERIDIAN, 'maya', 'Decide whether the partner API or its documentation comes first', '2026-12-21', 'high', 'Pilot kickoff, 18 Dec', 'confirmed', '2026-12-18T10:00:00.000Z'),
  ],
});

export const DEMO_PROJECTS: ProjectSnapshot[] = [northwind, harbor, atlas, meridian];

/** Notes behind the commitments above. A commitment ID is the meeting ID and the line it came from. */
export interface DemoMeeting { meetingId: string; projectId: string; title: string; date: string; participants: string[]; transcript: string }
export const DEMO_MEETINGS: DemoMeeting[] = [
  { meetingId: 'M-24', projectId: ATLAS, title: 'Design review', date: '2026-12-15', participants: ['Maya Chen', 'Jo Lindqvist', 'Dev Kapoor'], transcript: [
    'Action: Send the release plan to Atlas | assignee: Maya Chen | due: 2026-12-18 | priority: medium',
    'Decision: The workout cards are approved',
  ].join('\n') },
  { meetingId: 'M-25', projectId: HARBOR, title: 'Steering group', date: '2026-12-17', participants: ['Maya Chen', 'Ines Duarte', 'Elena Petrova'], transcript: [
    'Decision: Payments stay in the first release',
    'Action: Agree a new cutover date with the steering group | assignee: Maya Chen | due: 2026-12-22 | priority: high',
  ].join('\n') },
  { meetingId: 'M-27', projectId: MERIDIAN, title: 'Pilot kickoff', date: '2026-12-18', participants: ['Maya Chen', 'Ines Duarte', 'Kofi Mensah'], transcript: [
    'Decision: The partner pilot starts on 29 January',
    'Action: Decide whether the partner API or its documentation comes first | assignee: Maya Chen | due: 2026-12-21 | priority: high',
  ].join('\n') },
  { meetingId: 'M-30', projectId: HARBOR, title: 'Steering group', date: '2026-12-21', participants: ['Maya Chen', 'Ines Duarte', 'Elena Petrova'], transcript: [
    'Decision: 5 January is requested but not approved yet',
    'Action: Agree a new cutover date with the steering group | assignee: Maya Chen | due: 2026-12-24 | priority: high',
    'Action: Ask the payment provider for a test account | assignee: Elena Petrova | due: 2026-12-23 | priority: high',
  ].join('\n') },
  { meetingId: 'M-31', projectId: NORTHWIND, title: 'Standup', date: '2026-12-21', participants: ['Maya Chen', 'Sam Okoye', 'Lena Fischer', 'Mia Torres'], transcript: [
    'Decision: Client go-live stays on 30 December',
    'Action: Finish the authentication API | assignee: Sam Okoye | due: 2026-12-23 | priority: critical',
    'Action: Get a decision from Priya on the welcome email | assignee: Maya Chen | due: 2026-12-22 | priority: high',
    'Action: Prepare a client demo script',
  ].join('\n') },
  { meetingId: 'M-32', projectId: ATLAS, title: 'Release planning', date: '2026-12-22', participants: ['Maya Chen', 'Jo Lindqvist', 'Ruth Amadi'], transcript: [
    'Decision: Offline sync goes into this release',
    'Action: Confirm the app store submission date | assignee: Maya Chen | due: 2026-12-29 | priority: medium',
    'Action: Share the offline sync test plan | assignee: Ruth Amadi | due: 2026-12-29 | priority: medium',
  ].join('\n') },
];

export function createDemoSource(): SnapshotSource {
  const find = (id: string) => {
    const found = DEMO_PROJECTS.find((p) => p.projectId === id);
    if (!found) throw new Error(`Unknown project: ${id}`);
    return structuredClone(found);
  };
  return createSnapshotSource({
    projects: { isDemo: true, listProjectIds: async () => DEMO_PROJECTS.map((p) => p.projectId), loadProject: async (id) => find(id) },
    commitments: { commitments: async () => DEMO_PROJECTS.flatMap((p) => structuredClone(p.commitments)) },
    contributions: { contributions: async (id) => find(id).contributions },
  });
}
