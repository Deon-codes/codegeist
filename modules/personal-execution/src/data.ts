import {mockAdapter} from './mock.js';
import type {Commitment, Meeting, PersonalAdapter} from './index.js';
import type {WorkspaceMember} from './index.js';
import {analyzeMeeting,type MeetingAnalysis,type MeetingAnalysisProvider} from './analysis';

export type Project = {id:string; name:string; key:string};
export type Space = {id:string; name:string};
export type Page = {id:string; title:string};
export type Workspace = {employee:{accountId:string; name:string}; members?:WorkspaceMember[]; projects:Project[]; meetings:Meeting[]; tasks:Commitment[]; siteUrl?:string; demo:boolean; jiraConnected?:boolean; today?:string; warning?:string};
export type ProgressReport = {commitmentId:string; progressPercent?:number; remainingHours?:number; note?:string; blocker?:string|null};
export type Connection = {configured:boolean; jira:boolean; confluence:boolean; googleConfigured?:boolean; google?:boolean; googleCalendar?:boolean; groq?:{configured:boolean;freeTierConfirmed:boolean;model:string;supported:boolean}; message?:string};
export type GoogleCalendarEvent = {id:string;title:string;start:{date?:string;dateTime?:string;timeZone?:string};end:{date?:string;dateTime?:string;timeZone?:string};description:string;location:string;htmlLink:string;meetingLink:string;timeZone:string;status:string};
export type MeetConference = {name:string;startTime:string;endTime?:string};
export type MeetWatch = {id:string;code:string;title:string;status:string;employeeId:string;meetingId?:string;message?:string};
export const meetWatches=()=>api<MeetWatch[]>('google/watches');
export interface WorkspaceAdapter extends PersonalAdapter {
  analyze?:MeetingAnalysisProvider;
  revision?():Promise<string>;
  reportProgress?(report:ProgressReport):Promise<Workspace>;
  processMeeting?(meeting:Meeting):Promise<Workspace>;
  workspace():Promise<Workspace>;
  persist(meetings:Meeting[], tasks:Commitment[]):Promise<void>;
  spaces():Promise<Space[]>;
  pages(spaceId:string):Promise<Page[]>;
  page(pageId:string):Promise<Partial<Meeting>>;
}
const storageKey='chronosync-demo-v2';

export async function api<T>(path:string, init?:RequestInit):Promise<T> {
  const response=await fetch(`/api/${path}`,{...init,credentials:'same-origin',headers:{'Content-Type':'application/json',...init?.headers}});
  if(!response.ok) {const body=await response.json().catch(()=>({error:'Atlassian integration unavailable.'}));if(body.code==='signed_out')window.dispatchEvent(new Event('chronosync:signed-out'));throw new Error(body.error||`Request failed (${response.status})`);}
  return response.json() as Promise<T>;
}

export async function createDemoAdapter():Promise<WorkspaceAdapter> {
  const seed=mockAdapter();
  const employee=await seed.employee();
  let meetings=await seed.meetings(), tasks=await seed.commitments();
  try {const saved=localStorage.getItem(storageKey);if(saved){const parsed=JSON.parse(saved);meetings=parsed.meetings;tasks=parsed.tasks;}}catch{/* unavailable local storage */}
  const save=async(nextMeetings:Meeting[],nextTasks:Commitment[])=>{localStorage.setItem(storageKey,JSON.stringify({meetings:nextMeetings,tasks:nextTasks}));meetings=nextMeetings;tasks=nextTasks;};
  const projects=()=>Array.from(new Set([...meetings.map(m=>m.projectId),...tasks.map(t=>t.projectId)].filter((id):id is string=>!!id))).map(id=>({id,name:id,key:id}));
  const unavailable=async()=>{throw new Error('Connect Confluence to import accessible pages.');};
  const mappings=new Map(tasks.flatMap(t=>t.jiraIssueKey?[[t.commitmentId,t.jiraIssueKey] as const]:[]));
  return {isMock:true,analyze:async meeting=>{const context={members:[employee],priorCommitments:tasks,originEmployeeId:employee.accountId};if(!meeting.externalAnalysisAuthorized)return analyzeMeeting(meeting,context);try{return await api<MeetingAnalysis>('demo/meeting-intelligence',{method:'POST',body:JSON.stringify({meeting,priorCommitments:tasks})});}catch{return {...analyzeMeeting(meeting,context),analysisWarning:'Groq could not be reached. Local analysis was used.'};}},employee:async()=>employee,meetings:async()=>meetings,commitments:async()=>tasks,save:next=>save(meetings,next),persist:save,addMeeting:async meeting=>save([...meetings,meeting],tasks),workspace:async()=>({employee,members:[employee],projects:projects(),meetings,tasks,demo:true}),spaces:unavailable,pages:unavailable,page:unavailable,jira:{find:async task=>{const key=mappings.get(task.commitmentId);return key?[key]:[];},upsert:async(task,key)=>{let next=mappings.get(task.commitmentId)||key;if(!next){let counter=1;while([...mappings.values()].includes(`DEMO-${counter}`))counter++;next=`DEMO-${counter}`;}mappings.set(task.commitmentId,next);return next;}}};
}

export function createLiveAdapter():WorkspaceAdapter {
  const workspace=()=>api<Workspace>('workspace');
  const persist=(meetings:Meeting[],tasks:Commitment[])=>api<void>('workspace',{method:'PUT',body:JSON.stringify({meetings,tasks})});
  return {processMeeting:meeting=>api<Workspace>('workspace/meetings/process',{method:'POST',body:JSON.stringify(meeting)}),reportProgress:report=>api<Workspace>('workspace/tasks/progress',{method:'POST',body:JSON.stringify(report)}),revision:async()=>(await api<{revision:string}>('workspace/revision')).revision,workspace,persist,employee:async()=> (await workspace()).employee,meetings:async()=> (await workspace()).meetings,commitments:async()=> (await workspace()).tasks,save:async tasks=>persist((await workspace()).meetings,tasks),spaces:()=>api('spaces'),pages:id=>api(`pages?spaceId=${encodeURIComponent(id)}`),page:id=>api(`page?id=${encodeURIComponent(id)}`),jira:{find:task=>api(`jira/matches?id=${encodeURIComponent(task.commitmentId)}`),upsert:(task,key)=>api('jira/sync',{method:'POST',body:JSON.stringify({commitmentId:task.commitmentId,key})})}};
}
