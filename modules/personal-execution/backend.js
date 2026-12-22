import {randomUUID,createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,rename,open,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {getGoogleSession,googleStatus,connectGoogle,googleCallback,disconnectGoogle,meetingCode,listConferences,startWatch,listWatches,stopWatch,importGoogleMeeting} from './google-meet.js';
import {handleTranscriptionApi} from './transcription.js';
import {analyzeSemantically,groqAvailability} from './groq-analysis.js';
import {reconcileMeeting} from './src/index.js';

const directory=process.env.CHRONOSYNC_DATA_DIR?resolve(process.env.CHRONOSYNC_DATA_DIR):fileURLToPath(new URL('./.data',import.meta.url));
const clientId=process.env.ATLASSIAN_CLIENT_ID,clientSecret=process.env.ATLASSIAN_CLIENT_SECRET;
const redirectUri=process.env.ATLASSIAN_REDIRECT_URI||'http://127.0.0.1:5175/api/callback';
const configured=Boolean(clientId&&clientSecret);
const scopes='read:jira-user read:jira-work write:jira-work read:space:confluence read:page:confluence';
const sessions=new Map(),states=new Map(),locks=new Set(),stateWrites=new Map();
const hash=value=>createHash('sha256').update(value).digest('hex');
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const identityName=value=>String(value||'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
const cookie=id=>`chronosync_session=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600`;
const sessionId=req=>/\bchronosync_session=([a-f0-9-]+)/.exec(req.headers.cookie||'')?.[1];
const userPath=session=>resolve(directory,`${hash(`${session.site.id}:${session.employee.accountId}`)}.json`);
const sharedPath=session=>resolve(directory,`${hash(`shared:${session.site.id}`)}.shared.json`);
const legacyGooglePath=session=>resolve(directory,`${hash(`shared:${session.employee.accountId}`)}.shared.json`);
const normalize=value=>String(value||'').trim().toLowerCase();
const jqlEscape=value=>String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"');
const labelFor=task=>`chronosync-${hash(`${task.projectId}:${task.commitmentId}`).slice(0,28)}`;

async function remote(url,options={}){let response;try{response=await fetch(url,{...options,signal:AbortSignal.timeout(25000)});}catch{throw fail('Atlassian could not be reached.',502);}if(!response.ok)throw fail(`Atlassian request returned ${response.status}.`,response.status===401||response.status===403?response.status:502);return response.status===204?null:response.json();}
function request(session,kind,path,body,method=body?'POST':'GET'){const site=kind==='jira'?session.site:session.confluence;if(!site)throw fail('The product is disconnected.',409);return remote(`https://api.atlassian.com/ex/${kind}/${encodeURIComponent(site.id)}${path}`,{method,headers:{Authorization:`Bearer ${session.token}`,Accept:'application/json','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});}
async function body(req){let text='';for await(const chunk of req){text+=chunk;if(text.length>5_000_000)throw fail('Request too large.',413);}try{return JSON.parse(text||'{}');}catch{throw fail('Invalid JSON.');}}
async function readState(session){try{return JSON.parse(await readFile(userPath(session),'utf8'));}catch(e){if(e.code==='ENOENT')return {meetings:[],tasks:[]};throw e;}}
async function readShared(session){
  let current={tasks:[],members:[]};
  try{current=JSON.parse(await readFile(sharedPath(session),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(session.site.id==='google-meet'&&!current.migratedGoogleAccounts?.includes(session.employee.accountId)){
    try{const legacy=JSON.parse(await readFile(legacyGooglePath(session),'utf8'));current={...current,tasks:[...new Map([...visibleSharedTasks(legacy.tasks||[],session.employee.accountId),...current.tasks].map(task=>[task.commitmentId,task])).values()]};}catch(e){if(e.code!=='ENOENT')throw e;}
    current.migratedGoogleAccounts=[...(current.migratedGoogleAccounts||[]),session.employee.accountId];
  }
  return current;
}
export async function workspaceRevision(session){const values=await Promise.all([userPath(session),sharedPath(session)].map(async path=>{try{const info=await stat(path);return `${info.mtimeMs}:${info.size}`;}catch(error){if(error.code==='ENOENT')return '0:0';throw error;}}));return hash(values.join('|'));}
async function writeData(file,data){await mkdir(directory,{recursive:true,mode:0o700});const temp=`${file}.${randomUUID()}.tmp`;await writeFile(temp,JSON.stringify(data),{mode:0o600});await rename(temp,file);}
async function writeState(session,data){await writeData(userPath(session),data);}
async function mutateState(session,change){
  const path=userPath(session),previous=stateWrites.get(path)||Promise.resolve();
  const operation=previous.catch(()=>{}).then(async()=>{const next=change(await readState(session));await writeState(session,next);return next;});
  stateWrites.set(path,operation);
  try{return await operation;}finally{if(stateWrites.get(path)===operation)stateWrites.delete(path);}
}
async function mutateShared(session,change){
  const path=sharedPath(session),previous=stateWrites.get(path)||Promise.resolve();
  const operation=previous.catch(()=>{}).then(async()=>{const next=change(await readShared(session));await writeData(path,next);return next;});
  stateWrites.set(path,operation);
  try{return await operation;}finally{if(stateWrites.get(path)===operation)stateWrites.delete(path);}
}
async function saveGoogleMeeting(target,meeting,google){const members=target.workspaceMembers||[];let imported;await mutateState(target,state=>(imported=importGoogleMeeting(state,meeting,google,target.employee,members)));await mutateShared(target,state=>({...state,tasks:mergeSharedTasks(state.tasks,imported.tasks,target.employee.accountId,target.employee.name)}));}
async function search(session,jql,fields=['summary','project','assignee','duedate','priority','status','labels','created','updated']){const result=[];let nextPageToken;do{const page=await request(session,'jira','/rest/api/3/search/jql',{jql,fields,maxResults:100,...(nextPageToken?{nextPageToken}:{})});result.push(...(page.issues||[]));nextPageToken=page.nextPageToken;if(result.length>1000)throw fail('Too many Jira matches; narrow the query.',409);}while(nextPageToken);return result;}
const priorityFrom=name=>({highest:'critical',critical:'critical',high:'high',medium:'medium',low:'low',lowest:'low'}[normalize(name)]||null);
function asCommitment(issue,session){const f=issue.fields;return {commitmentId:`jira:${issue.id}`,projectId:f.project.id,jiraIssueKey:issue.key,assigneeId:f.assignee?.accountId||null,title:f.summary,description:f.summary,dueDate:f.duedate||null,priority:priorityFrom(f.priority?.name),status:f.status?.statusCategory?.key==='done'?'completed':'open',meetingId:'',sourceReference:`${session.site.url}/browse/${issue.key}`,createdAt:f.created||'',updatedAt:f.updated||'',confirmationStatus:'confirmed',conflictFlags:[],history:[]};}
async function membersForProjects(session,projects){
  const members=new Map([[session.employee.accountId,{...session.employee,projectIds:projects.map(project=>project.id)}]]);
  for(const project of projects){
    const users=await request(session,'jira',`/rest/api/3/user/assignable/search?project=${encodeURIComponent(project.key)}&maxResults=1000`);
    for(const user of users||[]){
      if(!user.accountId||!user.displayName||user.active===false)continue;
      const current=members.get(user.accountId)||{accountId:user.accountId,name:user.displayName,projectIds:[]};
      current.projectIds=[...new Set([...current.projectIds,project.id])];
      members.set(user.accountId,current);
    }
  }
  return [...members.values()];
}
export function visibleSharedTasks(tasks,accountId,employeeName,members){
  const namedMatches=members?.filter(member=>identityName(member.name)===identityName(employeeName))||[];
  const uniquelyNamed=members?namedMatches.length===1&&namedMatches[0].accountId===accountId:true;
  return tasks.filter(task=>task.assigneeId===accountId||task.originEmployeeId===accountId||!task.assigneeId&&task.confirmationStatus==='clarification'&&employeeName&&uniquelyNamed&&identityName(task.assigneeName)===identityName(employeeName));
}
export function mergeSharedTasks(existing,incoming,accountId,employeeName){
  const merged=existing.map(task=>({...task}));
  for(const input of incoming){
    const index=merged.findIndex(current=>current.commitmentId===input.commitmentId);
    if(index<0){
      if(input.originEmployeeId!==accountId&&!( !input.originEmployeeId&&input.assigneeId===accountId))continue;
      if(input.confirmationStatus==='confirmed'&&input.assigneeId!==accountId)throw fail('Only the assigned employee may confirm a commitment.',403);
      merged.push({...input,originEmployeeId:accountId});continue;
    }
    const current=merged[index];
    const verifiedClaim=current.assigneeId===null&&input.assigneeId===accountId&&input.confirmationStatus==='confirmed'&&employeeName&&identityName(current.assigneeName)===identityName(employeeName)&&identityName(input.assigneeName)===identityName(employeeName);
    if(current.originEmployeeId!==accountId&&current.assigneeId!==accountId&&!verifiedClaim)throw fail('Only the meeting owner or named employee may update this commitment.',403);
    if(current.assigneeId!==accountId&&!verifiedClaim&&input.confirmationStatus==='confirmed'){
      if(current.confirmationStatus==='confirmed')continue;
      throw fail('Only the assigned employee may confirm a commitment.',403);
    }
    if(current.assigneeId!==accountId&&['confirmed','rejected'].includes(current.confirmationStatus))continue;
    if(current.originEmployeeId!==accountId&&input.assigneeId!==current.assigneeId&&!verifiedClaim)throw fail('An employee cannot change the assigned employee of a received commitment.',403);
    if(current.assigneeId!==accountId&&!verifiedClaim&&input.assigneeId!==null&&['rejected','completed'].includes(input.confirmationStatus))throw fail('Only the assigned employee may reject or complete a commitment.',403);
    if(current.assigneeId!==accountId&&!verifiedClaim&&input.status==='completed')throw fail('Only the assigned employee may complete a commitment.',403);
    merged[index]={...input,originEmployeeId:current.originEmployeeId||accountId};
  }
  return merged;
}
async function googleWorkspaceMembers(session){
  const member={...session.employee,projectIds:['personal-meetings'],active:true};
  const state=await readShared(session);
  if(state.members?.some(item=>item.accountId===member.accountId&&item.name===member.name))return state.members;
  const saved=await mutateShared(session,current=>({...current,members:[...(current.members||[]).filter(item=>item.accountId!==member.accountId),member]}));
  return saved.members;
}
export async function workspace(session){
  const data=await readState(session);
  const membersGoogle=session.site.id==='google-meet'?await googleWorkspaceMembers(session):null;
  const shared=await readShared(session);
  if(membersGoogle){
    const sharedTasks=visibleSharedTasks(shared.tasks,session.employee.accountId,session.employee.name,membersGoogle);
    const privateTasks=visibleSharedTasks(data.tasks,session.employee.accountId,session.employee.name,membersGoogle);
    return {employee:session.employee,members:membersGoogle,projects:[{id:'personal-meetings',key:'MEET',name:'Personal meetings'}],meetings:data.meetings,tasks:[...new Map([...privateTasks,...sharedTasks].map(task=>[task.commitmentId,task])).values()],demo:false,jiraConnected:false};
  }
  const assigned=await search(session,'assignee = currentUser() ORDER BY updated DESC');
  const projectCandidates=visibleSharedTasks(shared.tasks,session.employee.accountId,session.employee.name);
  const privateCandidates=visibleSharedTasks(data.tasks,session.employee.accountId,session.employee.name);
  const taskRows=[...new Map([...privateCandidates,...projectCandidates].map(task=>[task.commitmentId,task])).values()];
  const projectMap=new Map(assigned.map(i=>[i.fields.project.id,{id:i.fields.project.id,key:i.fields.project.key,name:i.fields.project.name}]));
  for(const task of taskRows)if(task.projectId&&!projectMap.has(task.projectId))projectMap.set(task.projectId,{id:task.projectId,key:task.projectId,name:task.projectId});
  const projects=[...projectMap.values()];
  const members=await membersForProjects(session,projects);
  const sharedTasks=visibleSharedTasks(shared.tasks,session.employee.accountId,session.employee.name,members);
  const privateTasks=visibleSharedTasks(data.tasks,session.employee.accountId,session.employee.name,members);
  const tasks=[...new Map([...privateTasks,...sharedTasks].map(task=>[task.commitmentId,task])).values()];
  for(const issue of assigned){const existing=tasks.find(t=>t.jiraIssueKey===issue.key);if(!existing)tasks.push(asCommitment(issue,session));else if(existing.commitmentId.startsWith('jira:')&&Date.parse(issue.fields.updated||'')>Date.parse(existing.updatedAt||''))Object.assign(existing,asCommitment(issue,session));else if(Date.parse(issue.fields.updated||'')>Date.parse(existing.updatedAt||'')&&existing.confirmationStatus==='confirmed')existing.status=issue.fields.status?.statusCategory?.key==='done'?'completed':'open';}
  return {employee:session.employee,members,projects,meetings:data.meetings,tasks,siteUrl:session.site.url,demo:false,jiraConnected:true};
}
export async function saveWorkspace(session,data){
  if(!Array.isArray(data.meetings)||!Array.isArray(data.tasks)||!data.meetings.every(m=>typeof m.meetingId==='string'&&typeof m.transcript==='string'&&typeof m.sourceReference==='string')||!data.tasks.every(t=>typeof t.commitmentId==='string'&&typeof t.title==='string'&&typeof t.description==='string'&&Array.isArray(t.history)&&Array.isArray(t.conflictFlags)&&['confirmed','pending','clarification','rejected'].includes(t.confirmationStatus)&&['completed','open'].includes(t.status)))throw fail('Invalid workspace data.');
  {
    const roster=(await workspace(session)).members||[];
    for(const task of data.tasks){
      if(task.assigneeId&&task.assigneeId!==session.employee.accountId&&!roster.some(member=>member.accountId===task.assigneeId&&(!task.projectId||member.projectIds.includes(task.projectId))))throw fail('The assigned employee is not assignable in this project.',403);
    }
  }
  await mutateState(session,previous=>{
  const incomingMeetings=new Set(data.meetings.map(m=>m.meetingId));
  if(previous.meetings.some(m=>m.googleMeet&&!incomingMeetings.has(m.meetingId)))throw fail('A Google Meet was imported while you were editing. Refresh the workspace and review the updated tasks.',409);
  return {meetings:[...previous.meetings.filter(m=>!incomingMeetings.has(m.meetingId)),...data.meetings],tasks:previous.tasks};
  });
  await mutateShared(session,previous=>({...previous,tasks:mergeSharedTasks(previous.tasks,data.tasks,session.employee.accountId,session.employee.name)}));
}
export async function processWorkspaceMeeting(session,meeting){
  if(!meeting||typeof meeting.meetingId!=='string'||!meeting.meetingId||typeof meeting.title!=='string'||typeof meeting.transcript!=='string'||!meeting.transcript.trim()||typeof meeting.sourceReference!=='string'||typeof meeting.date!=='string')throw fail('Meeting details and a transcript are required.');
  const current=await workspace(session);
  const projectId=meeting.projectId||(session.site.id==='google-meet'?'personal-meetings':null);
  if(projectId&&!current.projects.some(project=>project.id===projectId))throw fail('Select an accessible project.',403);
  const members=current.members||[session.employee];
  const mappings=Array.isArray(meeting.participantIdentities)?meeting.participantIdentities:[];
  const {externalAnalysisAuthorized,...meetingData}=meeting;
  const normalized={...meetingData,projectId,participantIdentities:mappings.filter(identity=>identity&&typeof identity.name==='string'&&members.some(member=>member.accountId===identity.accountId&&(member.accountId===session.employee.accountId||[member.name,...(member.aliases||[])].some(name=>normalize(name)===normalize(identity.name)))))};
  const context={members,timeZone:meeting.timeZone,priorCommitments:current.tasks,originEmployeeId:session.employee.accountId};
  const analysis=await analyzeSemantically(normalized,context,{authorized:externalAnalysisAuthorized===true});
  const actor=session.employee.accountId;
  let processed;
  await mutateShared(session,previous=>{
    const visible=visibleSharedTasks(previous.tasks,actor);
    const incoming=analysis.commitments.map(task=>({...task,originEmployeeId:actor}));
    const reconciled=reconcileMeeting(visible,incoming,meeting.meetingId);
    const visibleIds=new Set(reconciled.map(task=>task.commitmentId));
    const retained=previous.tasks.filter(task=>task.originEmployeeId!==actor||visibleIds.has(task.commitmentId));
    const tasks=mergeSharedTasks(retained,reconciled,actor,session.employee.name);
    processed={...normalized,summary:analysis.summary,decisions:analysis.decisions,analysisWarning:analysis.analysisWarning,analysisProvider:analysis.analysisProvider,processingStatus:tasks.some(task=>task.history.some(entry=>entry.meetingId===meeting.meetingId)&&task.conflictFlags.length)?'needs-review':'processed'};
    return {...previous,tasks};
  });
  await mutateState(session,previous=>({...previous,meetings:[...previous.meetings.filter(existing=>existing.meetingId!==meeting.meetingId),processed]}));
  return workspace(session);
}
async function getTask(session,id){const state=await readShared(session);const task=state.tasks.find(t=>t.commitmentId===id);if(!task||task.assigneeId!==session.employee.accountId||task.confirmationStatus!=='confirmed'||task.conflictFlags.length||!/^\d+$/.test(task.projectId||''))throw fail('Confirm your own commitment and resolve conflicts first.',403);return task;}
async function matches(session,task){if(task.jiraIssueKey)return [task.jiraIssueKey];const marked=await search(session,`project = ${task.projectId} AND labels = "${labelFor(task)}"`,['summary']);if(marked.length)return marked.map(i=>i.key);return (await search(session,`project = ${task.projectId} AND summary ~ "${jqlEscape(task.title)}"`,['summary'])).filter(i=>normalize(i.fields.summary)===normalize(task.title)).map(i=>i.key);}
const adf=text=>({type:'doc',version:1,content:[{type:'paragraph',content:[{type:'text',text:text||'Meeting commitment'}]}]});
async function synchronize(session,id,requestedKey){const task=await getTask(session,id);const lock=`${session.site.id}:${id}`;if(locks.has(lock))throw fail('This commitment is already synchronizing.',409);locks.add(lock);try{const candidates=await matches(session,task);if(candidates.length>1||requestedKey&&!candidates.includes(requestedKey))throw fail('Resolve the Jira mapping before synchronizing.',409);let key=candidates[0];const fields={summary:task.title,description:adf(task.description),assignee:{accountId:session.employee.accountId},duedate:task.dueDate};if(task.priority){const result=await request(session,'jira','/rest/api/3/priority/search?maxResults=50');const priority=(result.values||[]).find(p=>normalize(p.name)===task.priority||(task.priority==='critical'&&normalize(p.name)==='highest'));if(!priority)throw fail('The Jira project has no matching priority.');fields.priority={id:priority.id};}if(key){const issue=await request(session,'jira',`/rest/api/3/issue/${encodeURIComponent(key)}?fields=project,assignee,status`);if(issue.fields.project.id!==task.projectId||issue.fields.assignee?.accountId!==session.employee.accountId)throw fail('The mapped issue must belong to your project and account.',403);await request(session,'jira',`/rest/api/3/issue/${encodeURIComponent(key)}`,{fields},'PUT');}else{const metadata=await request(session,'jira',`/rest/api/3/issue/createmeta/${task.projectId}/issuetypes`);const type=(metadata.issueTypes||metadata.values||[]).find(t=>normalize(t.name)==='task'&&!t.subtask);if(!type)throw fail('No Task issue type is available for this project.');await mkdir(directory,{recursive:true,mode:0o700});try{const marker=await open(resolve(directory,`${hash(lock)}.pending`),'wx',0o600);await marker.close();}catch(e){if(e.code==='EEXIST')throw fail('An earlier create attempt is unresolved. Map the issue from Jira before retrying.',409);throw e;}const result=await request(session,'jira','/rest/api/3/issue',{fields:{...fields,project:{id:task.projectId},issuetype:{id:type.id},labels:[labelFor(task)]}});key=result.key;}await mutateShared(session,latest=>({...latest,tasks:latest.tasks.map(t=>t.commitmentId===id?{...t,jiraIssueKey:key}:t)}));const issue=await request(session,'jira',`/rest/api/3/issue/${encodeURIComponent(key)}?fields=status`);if((issue.fields.status?.statusCategory?.key==='done')!==(task.status==='completed')){const {transitions}=await request(session,'jira',`/rest/api/3/issue/${encodeURIComponent(key)}/transitions`);const available=transitions.filter(t=>(t.to.statusCategory?.key==='done')===(task.status==='completed'));if(available.length!==1)throw fail(`Issue ${key} is mapped; select an appropriate Jira workflow transition.`,409);await request(session,'jira',`/rest/api/3/issue/${encodeURIComponent(key)}/transitions`,{transition:{id:available[0].id}});}return key;}finally{locks.delete(lock);}}
export function textFromAdf(node){if(!node||typeof node!=='object')return '';if(node.type==='text')return node.text||'';const text=(node.content||[]).map(textFromAdf).join('');return ['paragraph','heading','listItem','tableRow','taskItem','hardBreak'].includes(node.type)?text+'\n':text;}
async function collection(session,path){const output=[];let next=path;while(next){const data=await request(session,'confluence',next);output.push(...(data.results||[]));const link=data._links?.next;next=link?new URL(link,'https://example.invalid').pathname+new URL(link,'https://example.invalid').search:null;if(next&&!next.startsWith('/wiki/api/v2/'))throw fail('Unexpected pagination link.',502);if(output.length>1000)throw fail('Too many Confluence results; narrow the space.',409);}return output;}
async function connect(req,res){if(!configured)throw fail('Atlassian OAuth is not configured.',503);const id=randomUUID(),state=randomUUID();states.set(state,{id,expires:Date.now()+600000});const query=new URLSearchParams({audience:'api.atlassian.com',client_id:clientId,scope:scopes,redirect_uri:redirectUri,state,response_type:'code',prompt:'consent'});res.writeHead(302,{Location:`https://auth.atlassian.com/authorize?${query}`,'Set-Cookie':cookie(id)});res.end();}
async function callback(req,res,url){const state=url.searchParams.get('state'),record=states.get(state);states.delete(state);if(!record||record.expires<Date.now()||record.id!==sessionId(req)||!url.searchParams.get('code'))throw fail('OAuth authorization failed or expired.',403);const token=await remote('https://auth.atlassian.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'authorization_code',client_id:clientId,client_secret:clientSecret,code:url.searchParams.get('code'),redirect_uri:redirectUri})});const resources=await remote('https://api.atlassian.com/oauth/token/accessible-resources',{headers:{Authorization:`Bearer ${token.access_token}`}});const jira=resources.filter(r=>r.scopes?.includes('read:jira-work'));const site=process.env.ATLASSIAN_CLOUD_ID?jira.find(r=>r.id===process.env.ATLASSIAN_CLOUD_ID):jira.length===1?jira[0]:null;if(!site)throw fail('Authorize one Jira site or configure ATLASSIAN_CLOUD_ID.',409);const session={token:token.access_token,site,confluence:resources.find(r=>r.id===site.id&&r.scopes?.includes('read:page:confluence')),expires:Date.now()+token.expires_in*1000};const user=await request(session,'jira','/rest/api/3/myself');session.employee={accountId:user.accountId,name:user.displayName};sessions.set(record.id,session);res.writeHead(302,{Location:'/#/settings','Set-Cookie':cookie(record.id)});res.end();}

export async function handleApi(req,res,url){try{const path=url.pathname;let atlassian=sessions.get(sessionId(req));if(atlassian&&atlassian.expires<=Date.now())atlassian=null;const google=getGoogleSession(req);const session=atlassian||google;if(!['GET','HEAD'].includes(req.method)&&req.headers.origin&&!['http://127.0.0.1:5174','http://127.0.0.1:5175'].includes(req.headers.origin))throw fail('Invalid request origin.',403);if(path.startsWith('/api/transcriptions')){if(await handleTranscriptionApi(req,res,url))return;throw fail('Endpoint not found.',404);}if(path==='/api/session')return json(res,{configured,jira:!!atlassian,confluence:!!atlassian?.confluence,...googleStatus(req),groq:groqAvailability()});
if(path==='/api/google/connect'&&req.method==='GET')return await connectGoogle(req,res);
if(path==='/api/google/callback'&&req.method==='GET'){
  try{return await googleCallback(req,res,url);}catch(error){
    const message=error.status?error.message:'Google authorization could not be completed. Start the connection again.';
    res.writeHead(303,{Location:`/#/meetings?googleError=${encodeURIComponent(message)}`,'Cache-Control':'no-store'});
    res.end();return;
  }
}
if(path==='/api/google/disconnect'&&req.method==='POST'){disconnectGoogle(req,res);return json(res,{});}
if(path.startsWith('/api/google/')){
  if(!google)throw fail('Connect Google Meet first.',401);
  if(path==='/api/google/conferences'&&req.method==='GET'){const code=meetingCode(url.searchParams.get('link'));const records=await listConferences(google,code);return json(res,records.map(r=>({name:r.name,startTime:r.startTime,endTime:r.endTime})));}
  if(path==='/api/google/watches'&&req.method==='GET')return json(res,listWatches(google));
  if(path==='/api/google/watches'&&req.method==='POST'){const options=await body(req);if(session.site.id==='google-meet')options.projectId='personal-meetings';else{const available=await workspace(session);if(options.projectId&&!available.projects.some(p=>p.id===options.projectId))throw fail('Select an accessible Jira project.',403);session.workspaceMembers=available.members||[];options.projectId=options.projectId||null;}return json(res,await startWatch(google,session,options,saveGoogleMeeting));}
  if(path==='/api/google/stop'&&req.method==='POST'){const options=await body(req);stopWatch(google,options.id);return json(res,{});}
  throw fail('Endpoint not found.',404);
}if(path==='/api/connect'&&req.method==='GET')return await connect(req,res);if(path==='/api/callback'&&req.method==='GET')return await callback(req,res,url);if(path==='/api/disconnect'&&req.method==='POST'){sessions.delete(sessionId(req));res.setHeader('Set-Cookie','chronosync_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');return json(res,{});}if(path==='/api/demo/meeting-intelligence'&&req.method==='POST'){
  if(session)throw fail('Use authenticated workspace processing.',403);
  if(!['http://127.0.0.1:5174','http://127.0.0.1:5175'].includes(req.headers.origin))throw fail('Use the local ChronoSync app to authorize analysis.',403);
  const data=await body(req),meeting=data.meeting;
  if(!meeting||typeof meeting.transcript!=='string'||!meeting.transcript.trim()||typeof meeting.date!=='string')throw fail('A transcript and meeting date are required.');
  const employee={accountId:'demo-employee',name:'John',active:true};
  const {externalAnalysisAuthorized,...meetingData}=meeting;
  const priorCommitments=Array.isArray(data.priorCommitments)?data.priorCommitments.filter(task=>task&&typeof task.title==='string'&&typeof task.commitmentId==='string'&&(!task.assigneeId||task.assigneeId===employee.accountId)):[];
  const result=await analyzeSemantically(meetingData,{members:[employee],originEmployeeId:employee.accountId,priorCommitments,timeZone:meeting.timeZone},{authorized:externalAnalysisAuthorized===true});
  return json(res,result);
}
if(!session)throw fail('Connect Atlassian first.',401);if(path==='/api/workspace/revision'&&req.method==='GET')return json(res,{revision:await workspaceRevision(session)});if(path==='/api/workspace'&&req.method==='GET')return json(res,await workspace(session));if(path==='/api/workspace/meetings/process'&&req.method==='POST')return json(res,await processWorkspaceMeeting(session,await body(req))); if(path==='/api/workspace'&&req.method==='PUT'){await saveWorkspace(session,await body(req));return json(res,{});}if(path==='/api/spaces')return json(res,(await collection(session,'/wiki/api/v2/spaces?limit=100')).map(s=>({id:s.id,name:s.name})));if(path==='/api/pages'){const id=url.searchParams.get('spaceId');if(!/^\d+$/.test(id||''))throw fail('Invalid space.');return json(res,(await collection(session,`/wiki/api/v2/spaces/${id}/pages?limit=100`)).map(p=>({id:p.id,title:p.title})));}if(path==='/api/page'){const id=url.searchParams.get('id');if(!/^\d+$/.test(id||''))throw fail('Invalid page.');const page=await request(session,'confluence',`/wiki/api/v2/pages/${id}?body-format=atlas_doc_format`);const value=page.body?.atlas_doc_format?.value;if(!value)throw fail('The page has no readable content.');return json(res,{title:page.title,pageId:page.id,version:page.version?.number,sourceReference:`${session.confluence.url}/wiki${page._links?.webui||`/pages/${page.id}`}`,transcript:textFromAdf(typeof value==='string'?JSON.parse(value):value)});}if(path.startsWith('/api/jira/')&&!atlassian)throw fail('Connect Jira first.',401);if(path==='/api/jira/matches')return json(res,await matches(session,await getTask(session,url.searchParams.get('id'))));if(path==='/api/jira/sync'&&req.method==='POST'){const data=await body(req);return json(res,await synchronize(session,data.commitmentId,data.key));}throw fail('Endpoint not found.',404);}catch(e){json(res,{error:e.status?e.message:'The request could not be completed.'},e.status||500);}}
