import {extract, reconcileMeeting, type Commitment, type ExtractionContext, type Meeting} from './index.js';
import type {Workspace, WorkspaceAdapter} from './data';

export interface MeetingAnalysis { summary:string; decisions:string[]; commitments:Commitment[]; analysisProvider?:'groq'|'local'|'ollama'; analysisWarning?:string }
export type MeetingAnalysisProvider = (meeting:Meeting)=>Promise<MeetingAnalysis>;

/** Evidence-based local fallback. Contextual local fallback preserves source excerpts and unresolved identities. */
export function analyzeMeeting(meeting:Meeting,context:ExtractionContext={}):MeetingAnalysis {
  const commitments=extract(meeting,context);
  const decisions=meeting.transcript.split(/\r?\n/).flatMap(line=>{
    const text=line.trim();
    const match=/^\s*(?:[-*]\s*)?(?:decision|decided)\s*:\s*(.+)$/i.exec(text);
    if(match)return [match[1].trim()];
    return /^\s*we\s+(?:agreed|decided)\b/i.test(text)?[text]:[];
  });
  const summary=meeting.transcript.split(/\r?\n/).find(line=>/^\s*summary\s*:/i.test(line))?.replace(/^\s*summary\s*:\s*/i,'') || `${commitments.length} contextual action ${commitments.length===1?'item':'items'} and ${decisions.length} recorded ${decisions.length===1?'decision':'decisions'} found in the meeting notes.`;
  return {summary,decisions,commitments,analysisProvider:'local'};
}

export async function processMeetingIntelligence(meeting:Meeting, provider?:MeetingAnalysisProvider,context:ExtractionContext={}):Promise<MeetingAnalysis> {
  if(!provider)return analyzeMeeting(meeting,context);
  const result=await provider(meeting);
  if(!result||typeof result.summary!=='string'||!Array.isArray(result.decisions)||!Array.isArray(result.commitments))throw new Error('The configured extraction service returned invalid data.');
  const commitments=result.commitments.map((task,index)=>{
    if(!task||typeof task.title!=='string'||!task.title.trim()||typeof task.description!=='string'||!task.description.trim()||task.sourceExcerpt!==undefined&&(typeof task.sourceExcerpt!=='string'||!meeting.transcript.includes(task.sourceExcerpt))||!Array.isArray(task.history)||!task.history.length||task.history.some(entry=>!entry||typeof entry.text!=='string'||!entry.text||!meeting.transcript.includes(entry.text)||entry.sourceExcerpt!==undefined&&(typeof entry.sourceExcerpt!=='string'||!entry.sourceExcerpt||!meeting.transcript.includes(entry.sourceExcerpt))))throw new Error('An extracted assignment is missing transcript evidence.');
    const flags=[...(Array.isArray(task.conflictFlags)?task.conflictFlags:[])];
    if(task.assigneeId!==undefined&&task.assigneeId!==null&&typeof task.assigneeId!=='string')throw new Error('An extracted employee identity is invalid.');
    let assigneeId=task.assigneeId||null;
    if(assigneeId&&context.members&&!context.members.some(member=>member.accountId===assigneeId&&member.active!==false&&(!meeting.projectId||!member.projectIds||member.projectIds.includes(meeting.projectId))))assigneeId=null;
    if(!assigneeId)flags.push('ambiguous ownership');
    if(!meeting.projectId)flags.push('missing project');
    if(task.dueDate!==undefined&&task.dueDate!==null&&(typeof task.dueDate!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)||Number.isNaN(Date.parse(`${task.dueDate}T00:00:00Z`))||new Date(`${task.dueDate}T00:00:00Z`).toISOString().slice(0,10)!==task.dueDate))throw new Error('An extracted deadline is invalid.');
    if(task.confidence!==undefined&&(!Number.isFinite(task.confidence)||task.confidence<0||task.confidence>1))throw new Error('An extracted confidence score is invalid.');
    if(task.priority!==undefined&&task.priority!==null&&!['critical','high','medium','low'].includes(task.priority))throw new Error('An extracted priority is invalid.');
    const confirmationStatus:'clarification'|'pending'=flags.length||task.confidence!==undefined&&task.confidence<.7?'clarification':'pending';
    const previous=context.priorCommitments?.find(item=>item.commitmentId===task.commitmentId&&item.projectId===meeting.projectId);
    return {...task,commitmentId:previous?.commitmentId||`${meeting.meetingId}:${index+1}`,meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,sourceExcerpt:task.sourceExcerpt||task.history[0].sourceExcerpt||task.history[0].text,assigneeId,...(task.originEmployeeId||context.originEmployeeId?{originEmployeeId:task.originEmployeeId||context.originEmployeeId}:{}),projectId:meeting.projectId,dueDate:task.dueDate||null,priority:task.priority||null,jiraIssueKey:null,createdAt:meeting.date,updatedAt:meeting.date,status:'open' as const,confirmationStatus,conflictFlags:[...new Set(flags)],history:task.history.map(entry=>({...entry,meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,date:meeting.date}))};
  });
  if(result.decisions.some(decision=>typeof decision!=='string'||!meeting.transcript.includes(decision)))throw new Error('A decision is missing transcript evidence.');
  return {...result,commitments};
}

/** Recover old recordings that were marked processed even though the former extractor found nothing. */
export async function recoverEmptyRecordings(adapter:WorkspaceAdapter, initial:Workspace):Promise<Workspace>{
  let workspace=initial;
  const candidates=initial.meetings.filter(meeting=>
    meeting.processingStatus==='processed'&&/^0\s+(?:explicit|contextual)\s+action items?\b/i.test(meeting.summary||'')&&
    (meeting.transcriptionJobId||meeting.transcriptSegments?.length)&&
    !initial.tasks.some(task=>task.meetingId===meeting.meetingId||task.history.some(entry=>entry.meetingId===meeting.meetingId)));
  for(const meeting of candidates){
    const context={members:workspace.members||[workspace.employee],originEmployeeId:workspace.employee.accountId,timeZone:meeting.timeZone,priorCommitments:workspace.tasks};
    const result=analyzeMeeting(meeting,context);
    if(!result.commitments.length)continue;
    if(adapter.processMeeting){workspace=await adapter.processMeeting({...meeting,externalAnalysisAuthorized:false});continue;}
    const tasks=reconcileMeeting(workspace.tasks,result.commitments,meeting.meetingId);
    const repaired:Meeting={...meeting,summary:result.summary,decisions:result.decisions,analysisProvider:'local',processingStatus:result.commitments.some(task=>task.conflictFlags.length)?'needs-review':'processed'};
    await adapter.persist(workspace.meetings.map(existing=>existing.meetingId===meeting.meetingId?repaired:existing),tasks);
    workspace=await adapter.workspace();
  }
  return workspace;
}
