import {extract, type Commitment, type Meeting} from './index.js';

export interface MeetingAnalysis { summary:string; decisions:string[]; commitments:Commitment[] }
export type MeetingAnalysisProvider = (meeting:Meeting)=>Promise<MeetingAnalysis>;

/** Evidence-based local fallback. Only explicit statements become commitments or decisions. */
export function analyzeMeeting(meeting:Meeting):MeetingAnalysis {
  const commitments=extract(meeting);
  const decisions=meeting.transcript.split(/\r?\n/).flatMap(line=>{
    const match=/^\s*(?:[-*]\s*)?(?:decision|decided)\s*:\s*(.+)$/i.exec(line);
    return match ? [match[1].trim()] : [];
  });
  const summary=meeting.transcript.split(/\r?\n/).find(line=>/^\s*summary\s*:/i.test(line))?.replace(/^\s*summary\s*:\s*/i,'') || `${commitments.length} explicit action ${commitments.length===1?'item':'items'} and ${decisions.length} recorded ${decisions.length===1?'decision':'decisions'} found in the meeting notes.`;
  return {summary,decisions,commitments};
}

export async function processMeetingIntelligence(meeting:Meeting, provider?:MeetingAnalysisProvider):Promise<MeetingAnalysis> {
  if(!provider)return analyzeMeeting(meeting);
  const result=await provider(meeting);
  if(!result||typeof result.summary!=='string'||!Array.isArray(result.decisions)||!Array.isArray(result.commitments))throw new Error('The configured extraction service returned invalid data.');
  const commitments=result.commitments.map((task,index)=>{
    if(!task.title?.trim()||typeof task.description!=='string'||!Array.isArray(task.history)||!task.history.length||task.history.some(entry=>!entry.text||!meeting.transcript.includes(entry.text)))throw new Error('An extracted assignment is missing transcript evidence.');
    const flags=[...(Array.isArray(task.conflictFlags)?task.conflictFlags:[])];
    if(!task.assigneeId)flags.push('ambiguous ownership');
    if(task.dueDate&&!/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate))throw new Error('An extracted deadline is invalid.');
    return {...task,commitmentId:`${meeting.meetingId}:${index+1}`,meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,assigneeId:task.assigneeId||null,projectId:meeting.projectId,dueDate:task.dueDate||null,priority:task.priority||null,jiraIssueKey:null,createdAt:meeting.date,updatedAt:meeting.date,status:'open' as const,confirmationStatus:'pending' as const,conflictFlags:[...new Set(flags)],history:task.history.map(entry=>({...entry,meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,date:meeting.date}))};
  });
  if(result.decisions.some(decision=>typeof decision!=='string'||!meeting.transcript.includes(decision)))throw new Error('A decision is missing transcript evidence.');
  return {...result,commitments};
}
