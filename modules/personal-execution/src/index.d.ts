export type Priority = 'critical' | 'high' | 'medium' | 'low';
export interface Meeting { meetingId: string; title: string; date: string; projectId: string | null; sourceReference: string; transcript: string; isMock?: boolean; participants?:string[]; pageId?:string; version?:number; summary?:string; decisions?:string[]; processingStatus?:'processed'|'needs-review'; projectContext?:{title:string;sourceReference:string;transcript:string;pageId?:string;version?:number}[]; googleMeet?:{conferenceRecord:string;endedAt:string;transcripts:string[];people?:{displayName:string;googleUser:string|null}[];entries:{name:string;participant:string;text:string;displayName:string;googleUser:string|null;startTime:string;endTime:string}[]} }
export interface Instruction { meetingId: string; sourceReference: string; date: string; text: string; assigneeId: string | null; dueDate: string | null; priority: Priority | null; sourceEntryId?:string; startTime?:string }
export interface Commitment {
  commitmentId: string; projectId: string | null; jiraIssueKey: string | null; assigneeId: string | null; title: string; description: string; dueDate: string | null; priority: Priority | null; status: 'open' | 'completed'; meetingId: string; sourceReference: string; createdAt: string; updatedAt: string; confirmationStatus: 'pending' | 'confirmed' | 'rejected' | 'clarification'; conflictFlags: string[]; history: Instruction[];
}
export interface JiraAdapter { find(task: Commitment): Promise<string[]>; upsert(task: Commitment, existingKey: string | null): Promise<string> }
/** Implement using Member 5's authenticated data access, storage and permissions. */
export interface PersonalAdapter { isMock?:boolean; employee(): Promise<{accountId:string; name:string}>; meetings(): Promise<Meeting[]>; commitments(): Promise<Commitment[]>; save(commitments: Commitment[]): Promise<void>; addMeeting?(meeting: Meeting): Promise<void>; jira: JiraAdapter }
export interface Reminder { id: string; commitmentId: string; title: string; detail: string; kind: string }
export function extract(meeting: Meeting): Commitment[];
export function reconcile(current: Commitment[], incoming: Commitment[]): Commitment[];
export function confirm(task: Commitment, details: {assigneeId:string; dueDate:string|null; priority:Priority|null; projectId:string|null}, now?:string): Commitment;
export function complete(task: Commitment, now?:string): Commitment;
export function personalTasks(tasks:Commitment[], accountId:string, today:string): Commitment[];
export function reminders(tasks:Commitment[], today:string, seen?:Set<string>): Reminder[];
export function syncJira(task:Commitment, adapter:JiraAdapter): Promise<Commitment>;
