export type Priority = 'critical' | 'high' | 'medium' | 'low';
export interface WorkspaceMember { accountId:string; name:string; aliases?:string[]; active?:boolean; timeZone?:string; projectIds?:string[] }
export interface ExtractionContext { members?:WorkspaceMember[]; timeZone?:string; priorCommitments?:Commitment[]; originEmployeeId?:string }
export interface Meeting { meetingId: string; title: string; date: string; timeZone?:string; projectId: string | null; sourceReference: string; transcript: string; transcriptSegments?:{startTime:number;endTime:number;text:string;confidence?:number}[]; transcriptionJobId?:string; analysisWarning?:string; isMock?: boolean; participants?:string[]; participantIdentities?:{name:string;accountId:string|null}[]; pageId?:string; version?:number; summary?:string; decisions?:string[]; processingStatus?:'processed'|'needs-review'; externalAnalysisAuthorized?:boolean; analysisProvider?:'groq'|'local'|'ollama'; projectContext?:{title:string;sourceReference:string;transcript:string;pageId?:string;version?:number}[]; googleMeet?:{conferenceRecord:string;endedAt:string;transcripts:string[];people?:{displayName:string;googleUser:string|null}[];entries:{name:string;participant:string;text:string;displayName:string;googleUser:string|null;startTime:string;endTime:string}[]} }
export interface Instruction { meetingId: string; sourceReference: string; date: string; text: string; sourceExcerpt?:string; instructionType?:'commitment'|'deadline-revision'|'delegation'|'acceptance'; assigneeId: string | null; assigneeName?:string; previousAssigneeId?:string|null; previousAssigneeName?:string; dueDate: string | null; previousDueDate?:string|null; priority: Priority | null; confidence?:number; sourceEntryId?:string; startTime?:string; timestampMs?:number }
export interface Commitment {
  commitmentId: string; projectId: string | null; jiraIssueKey: string | null; assigneeId: string | null; assigneeName?:string; title: string; description: string; sourceExcerpt?:string; confidence?:number; originEmployeeId?:string; timestampMs?:number; dueDate: string | null; priority: Priority | null; status: 'open' | 'completed'; meetingId: string; sourceReference: string; createdAt: string; updatedAt: string; confirmationStatus: 'pending' | 'confirmed' | 'rejected' | 'clarification'; conflictFlags: string[]; history: Instruction[];
  /** Set by the server. `managedBy` means a project lead decides the owner, date and priority. */
  taskId?:string; managedBy?:string; progressPercent?:number; remainingHours?:number; blocker?:{description:string;reportedAt:string}|null; correctiveFor?:string;
}
export interface JiraAdapter { find(task: Commitment): Promise<string[]>; upsert(task: Commitment, existingKey: string | null): Promise<string> }
/** Implement using Member 5's authenticated data access, storage and permissions. */
export interface PersonalAdapter { isMock?:boolean; employee(): Promise<{accountId:string; name:string}>; meetings(): Promise<Meeting[]>; commitments(): Promise<Commitment[]>; save(commitments: Commitment[]): Promise<void>; addMeeting?(meeting: Meeting): Promise<void>; jira: JiraAdapter }
export interface Reminder { id: string; commitmentId: string; title: string; detail: string; kind: string; priority?:Priority|null }
export function extract(meeting: Meeting, context?:ExtractionContext): Commitment[];
export function resolveMeetingDeadline(text:string,meeting:Meeting,context?:ExtractionContext):{date:string|null;ambiguous:boolean;text:string};
export function resolveParticipantIdentity(name:string|null,meeting:Meeting,context?:ExtractionContext):{member:WorkspaceMember|null;name:string|null;flags:string[]};
export function reconcileMeeting(current:Commitment[],incoming:Commitment[],meetingId:string):Commitment[];
export function reconcile(current: Commitment[], incoming: Commitment[]): Commitment[];
export function confirm(task: Commitment, details: {assigneeId:string; dueDate:string|null; priority:Priority|null; projectId:string|null}, now?:string): Commitment;
export function complete(task: Commitment, now?:string): Commitment;
export function personalTasks(tasks:Commitment[], accountId:string, today:string): Commitment[];
export function reminders(tasks:Commitment[], today:string, seen?:Set<string>): Reminder[];
export function syncJira(task:Commitment, adapter:JiraAdapter): Promise<Commitment>;
