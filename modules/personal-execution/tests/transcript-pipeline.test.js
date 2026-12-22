import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {extract,personalTasks,reconcileMeeting,confirm} from '../src/index.js';
import {analyzeLocally} from '../local-analysis.js';

const transcript="Okay, Dion, can you please work on the project and if Detective Part so that we can ensure that what we deliver was originally promised with the client. Can you make sure that we have an established version controller baseline of everything which was done in the project? Can you also ensure that we use atlation products like Jira, Loom and Team Workraft? Yeah, sure, that's a lot of work though. Do you want to delegate some of this to your team? Yeah, can you delegate the Jira part to Hazel, please? Is that fine with you Hazel? Yeah, yeah, I'll get on that.";
const members=['Hazel','Aahana','Deon'].map(name=>({accountId:`google:test-${name.toLowerCase()}`,name,projectIds:['personal-meetings'],active:true}));
const meeting={meetingId:'failed-recording',title:'Actual failed recording',projectId:'personal-meetings',date:'2026-12-22',sourceReference:'Local recording',participants:['Hazel','Aahana','Deon'],transcript};
const expected=[['Deon','Project Drift Detector implementation'],['Deon','Establish version-controlled project baseline'],['Deon','Loom and Teamwork Graph integration'],['Hazel','Jira integration']];
const executionSegments=[
  {startTime:0,endTime:7000,text:'Okay, Hazel, your task is to check the backend, you have to also check whether the Jira workflow has been properly integrated.'},
  {startTime:7000,endTime:16000,text:"Also, you have to make sure the PPT slides for tomorrow's presentation has been done and you have to check the other members work as well."},
  {startTime:18000,endTime:21000,text:"Yeah, I'll make sure everything is in place."},
  {startTime:21000,endTime:22000,text:'Thank you.'},
  {startTime:23000,endTime:23000,text:'Sure.'},
];
const executionMeeting={...meeting,meetingId:'execution-screenshot',title:'Testing with execution',participants:['Hazel','Deon'],transcript:executionSegments.map(segment=>segment.text).join('\n'),transcriptSegments:executionSegments};
const executionTitles=['check the backend','Verify Jira workflow integration',"Ensure PPT slides for tomorrow's presentation are complete",'check the other members work'];

test('actual failed transcript yields four evidence-grounded commitments and final delegation',()=>{
  const tasks=extract(meeting,{members,originEmployeeId:members[0].accountId});
  assert.deepEqual(tasks.map(t=>[t.assigneeName,t.title]),expected);
  assert.ok(tasks.every(t=>t.dueDate===null&&t.priority===null&&t.history.every(h=>transcript.includes(h.text))&&Number.isFinite(t.confidence)));
  assert.ok(tasks[0].conflictFlags.some(flag=>flag.includes('Dion → Deon')));
  assert.ok(tasks[0].conflictFlags.some(flag=>flag.includes('Project Drift Detector')));
  const delegated=tasks.at(-1);
  assert.equal(delegated.history.find(h=>h.instructionType==='delegation').previousAssigneeId,members[2].accountId);
  assert.ok(delegated.history.some(h=>h.instructionType==='acceptance'&&h.text.includes("I'll get on that")));
  assert.equal(delegated.confirmationStatus,'pending');
  assert.equal(personalTasks(tasks,members[0].accountId,meeting.date).length,1);
  assert.equal(personalTasks(tasks,members[1].accountId,meeting.date).length,0);
  assert.equal(personalTasks(tasks,members[2].accountId,meeting.date).length,3);
  const reprocessed=reconcileMeeting(tasks,extract(meeting,{members,originEmployeeId:members[0].accountId}),meeting.meetingId);
  assert.equal(reprocessed.length,4);
  console.log('Regression output:',JSON.stringify(tasks.map(t=>({employee:t.assigneeName,title:t.title,dueDate:t.dueDate,priority:t.priority,status:t.confirmationStatus}))));
});

test('timestamped segments can break a request without destroying it; unresolved identities retain their assignments',()=>{
  const segments=[{startTime:100,endTime:500,text:'Okay, Dion,'},{startTime:500,endTime:850,text:'can you please work on the project and if Detective Part?'},{startTime:850,endTime:1200,text:'Can you also ensure that we use Jira and Loom?'}];
  const source={...meeting,transcript:segments.map(s=>s.text).join('\n'),transcriptSegments:segments};
  const tasks=extract(source,{members:[members[0]]});
  assert.equal(tasks.length,2);
  assert.equal(tasks[0].assigneeName,'Deon');assert.equal(tasks[0].assigneeId,null);
  assert.equal(tasks[0].timestampMs,100);assert.ok(source.transcript.includes(tasks[0].sourceExcerpt));
});

test('screenshot recording extracts four chained obligations from the named addressee',()=>{
  const tasks=extract(executionMeeting,{members});
  assert.deepEqual(tasks.map(t=>t.title),executionTitles);
  assert.ok(tasks.every(t=>t.assigneeId===members[0].accountId&&t.dueDate===null&&t.history.some(h=>h.instructionType==='acceptance')));
  assert.deepEqual(tasks.map(t=>t.timestampMs),[0,0,7000,7000]);
  assert.ok(tasks.every(t=>executionMeeting.transcript.includes(t.sourceExcerpt)));
  console.log('Execution screenshot regression:',JSON.stringify(tasks.map(t=>({employee:t.assigneeName,title:t.title,deadline:t.dueDate}))));
});

test('a recorder may explicitly link their spoken name to their verified employee identity',()=>{
  const current={accountId:'current-employee',name:'Authenticated profile',projectIds:['personal-meetings']};
  const unresolved=extract(executionMeeting,{members:[current]});
  assert.equal(unresolved.length,4);
  assert.ok(unresolved.every(task=>task.assigneeId===null&&task.assigneeName==='Hazel'));
  const mapped={...executionMeeting,participantIdentities:[{name:'Hazel',accountId:current.accountId}]};
  const tasks=extract(mapped,{members:[current]});
  assert.equal(personalTasks(reconcileMeeting(unresolved,tasks,mapped.meetingId),current.accountId,mapped.date).length,4);
  assert.ok(tasks.every(task=>task.assigneeName==='Hazel'));
});

test('local Ollama adapter uses structured evidence and falls back for invented evidence',async()=>{
  const text='Hazel, can you please review the API?';
  const source={...meeting,transcript:text};
  const result={summary:'API review requested.',decisions:[],commitments:[{title:'Review API',ownerName:'Hazel',dueDate:null,priority:null,confidence:.9,evidence:[{text,kind:'commitment'}]}]};
  const request=async(url,options)=>{assert.equal(url,'http://127.0.0.1:11434/api/chat');assert.equal(JSON.parse(options.body).stream,false);return {ok:true,json:async()=>({message:{content:JSON.stringify(result)}})};};
  const output=await analyzeLocally(source,{members},request,'local-fixture');
  assert.equal(output.commitments[0].assigneeId,members[0].accountId);
  assert.equal(output.commitments[0].sourceExcerpt,text);
  result.commitments[0].evidence[0].text='Invented assignment';
  const fallback=await analyzeLocally(source,{members},request,'local-fixture');
  assert.ok(fallback.analysisWarning);assert.equal(fallback.commitments[0].assigneeId,members[0].accountId);
  assert.equal(fallback.commitments[0].sourceExcerpt,text);
});

test('authenticated workspace processing persists all owners, refresh sees pending tasks, and retry is idempotent',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'chronosync-pipeline-'));
  const previous=process.env.CHRONOSYNC_DATA_DIR;
  process.env.CHRONOSYNC_DATA_DIR=dir;
  process.env.CHRONOSYNC_OLLAMA_MODEL='';
  try{
    const {workspace,processWorkspaceMeeting,saveWorkspace,workspaceRevision}=await import('../backend.js');
    const sessions=members.map(member=>({site:{id:'google-meet'},employee:{accountId:member.accountId,name:member.name}}));
    await Promise.all(sessions.map(workspace));
    const outsider={site:{id:'google-meet'},employee:{accountId:'google:test-outsider',name:'Outsider'}};
    const before=await workspaceRevision(sessions[2]);
    const result=await processWorkspaceMeeting(sessions[0],meeting);
    assert.equal(result.meetings.length,1);assert.equal(result.tasks.length,4);
    assert.notEqual(await workspaceRevision(sessions[2]),before);
    const hazel=await workspace(sessions[0]),deon=await workspace(sessions[2]),aahana=await workspace(sessions[1]);
    assert.deepEqual(personalTasks(hazel.tasks,members[0].accountId,meeting.date).map(t=>t.title),['Jira integration']);
    assert.equal(personalTasks(deon.tasks,members[2].accountId,meeting.date).length,3);
    assert.equal(aahana.tasks.length,0);assert.equal((await workspace(outsider)).tasks.length,0);
    assert.equal((await processWorkspaceMeeting(sessions[0],meeting)).tasks.length,4);
    const jira=hazel.tasks.find(task=>task.assigneeId===members[0].accountId);
    const deonTask=deon.tasks[0];
    await assert.rejects(saveWorkspace(sessions[0],{meetings:hazel.meetings,tasks:[{...deonTask,confirmationStatus:'confirmed'}]}),/Only the assigned employee/);
    await assert.rejects(saveWorkspace(outsider,{meetings:[],tasks:[{...jira,title:'Forged task',originEmployeeId:outsider.employee.accountId,assigneeId:outsider.employee.accountId}]}),/Only the meeting owner or named employee/);
    assert.equal((await workspace(outsider)).tasks.length,0);
    await saveWorkspace(sessions[0],{meetings:hazel.meetings,tasks:[confirm(jira,jira)]});
    const updated=await workspace(sessions[0]);
    assert.equal(updated.tasks.find(t=>t.commitmentId===jira.commitmentId).confirmationStatus,'confirmed');
    assert.equal((await processWorkspaceMeeting(sessions[0],meeting)).tasks.length,4);
    await processWorkspaceMeeting(sessions[0],executionMeeting);
    const afterExecution=await workspace(sessions[0]);
    assert.deepEqual(afterExecution.tasks.filter(t=>t.history.some(h=>h.meetingId===executionMeeting.meetingId)).map(t=>t.title),executionTitles);
    assert.equal(personalTasks(afterExecution.tasks,members[0].accountId,executionMeeting.date).filter(t=>t.meetingId===executionMeeting.meetingId).length,4);
    assert.equal((await processWorkspaceMeeting(sessions[0],executionMeeting)).tasks.length,8);
  }finally{
    if(previous===undefined)delete process.env.CHRONOSYNC_DATA_DIR;else process.env.CHRONOSYNC_DATA_DIR=previous;
    if(resolve(dir).startsWith(resolve(tmpdir())+sep))await rm(dir,{recursive:true,force:true});
  }
});

test('a named recipient can see and confirm only their own previously unresolved assignment',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'chronosync-claim-'));
  const previous=process.env.CHRONOSYNC_DATA_DIR;
  process.env.CHRONOSYNC_DATA_DIR=dir;
  try{
    const {workspace,saveWorkspace}=await import('../backend.js');
    const [hazel,deon,outsider]=members.map(member=>({site:{id:'google-meet'},employee:{accountId:member.accountId,name:member.name}}));
    const unknown={site:{id:'google-meet'},employee:{accountId:'google:test-outsider',name:'Outsider'}};
    await Promise.all([hazel,deon,outsider,unknown].map(workspace));
    const unresolved={commitmentId:'unresolved-meeting-task',originEmployeeId:deon.employee.accountId,assigneeId:null,assigneeName:'Hazel',projectId:'personal-meetings',jiraIssueKey:null,title:'Review API',description:'Hazel, please review the API.',sourceExcerpt:'Hazel, please review the API.',confidence:.8,status:'open',meetingId:'private-meeting',sourceReference:'Local recording',createdAt:'2026-12-22',updatedAt:'2026-12-22',confirmationStatus:'clarification',conflictFlags:['ambiguous ownership'],history:[{meetingId:'private-meeting',sourceReference:'Local recording',date:'2026-12-22',text:'Hazel, please review the API.',assigneeId:null,dueDate:null,priority:null}]};
    await saveWorkspace(deon,{meetings:[],tasks:[unresolved]});
    assert.equal((await workspace(hazel)).tasks[0].assigneeId,null);
    assert.equal((await workspace(outsider)).tasks.length,0);
    await saveWorkspace(hazel,{meetings:[],tasks:[{...unresolved,assigneeId:hazel.employee.accountId,confirmationStatus:'confirmed',conflictFlags:[]}]});
    assert.equal((await workspace(hazel)).tasks[0].assigneeId,hazel.employee.accountId);
    assert.equal((await workspace(deon)).tasks[0].confirmationStatus,'confirmed');
    await assert.rejects(saveWorkspace(outsider,{meetings:[],tasks:[{...unresolved,assigneeId:outsider.employee.accountId,confirmationStatus:'confirmed'}]}),/named employee/);
  }finally{
    if(previous===undefined)delete process.env.CHRONOSYNC_DATA_DIR;else process.env.CHRONOSYNC_DATA_DIR=previous;
    if(resolve(dir).startsWith(resolve(tmpdir())+sep))await rm(dir,{recursive:true,force:true});
  }
});

test('a referenced acceptance does not create a second vague task',()=>{const source={...meeting,transcript:"Hazel, can you please review the API? Hazel: I'll handle that."};const tasks=extract(source,{members});assert.equal(tasks.length,1);assert.equal(tasks[0].assigneeId,members[0].accountId);assert.equal(tasks[0].history.at(-1).instructionType,'acceptance');});
