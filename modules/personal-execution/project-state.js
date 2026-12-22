import {randomUUID} from 'node:crypto';
import {fail} from './errors.js';

/**
 * Rules for the one shared record of projects. Meeting commitments and project
 * tasks live in the same file, linked by `taskId`, so a change made by an
 * employee or a lead is what every page reads next. Pure functions, no I/O.
 */
export const APP_SITE='chronosync';
const priorities=['critical','high','medium','low'];
const pad=value=>String(value).padStart(2,'0');
export const isDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(`${value}T00:00:00Z`))&&new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value;
/** Demo projects stay on one fixed day, so the demo always tells the same story. */
export const todayOf=state=>state.demoDate||(date=>`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`)(new Date());
export const projectOf=(state,projectId)=>(state.projects||[]).find(item=>item.projectId===projectId);
const taskOf=(state,commitment)=>commitment.taskId&&projectOf(state,commitment.projectId)?.tasks.find(item=>item.taskId===commitment.taskId);
const linkedTo=(state,projectId,taskId)=>state.tasks.filter(item=>item.projectId===projectId&&item.taskId===taskId);
const sourceFor=(id,title,recordedAt)=>({evidenceId:`chronosync:${id}`,source:'chronosync',sourceId:id,title,url:'',recordedAt});

function noteEvidence(state,project,task,status,actor,now){
  const drift=state.drift?.[project.projectId];
  if(!drift)return;
  const earlier=drift.evidence.filter(item=>item.source==='jira'&&item.sourceId===task.key).at(-1);
  // Keep the criterion IDs, so the drift check still knows what this work was for.
  const covers=[...new Set(`${earlier?.text||''}`.match(/AC-[A-Z]+-\d+/g)||[])];
  drift.evidence.push({
    id:`EV-${randomUUID()}`,projectId:project.projectId,source:'jira',sourceId:task.key,title:task.title,
    text:`${task.title}. Status reported in ChronoSync by ${actor.name}: ${status}.${covers.length?` Covers ${covers.join(', ')}.`:''}`,
    url:earlier?.url||task.source.url||'#',recordedAt:now,retrievedAt:now,isMock:Boolean(project.isDemo),metadata:{author:actor.name,status},
  });
}
/** Every report is stored. Only the newest status of an issue counts. */
export function currentEvidence(evidence){
  const newest=new Map();
  for(const item of evidence)if(item.source==='jira'&&(newest.get(item.sourceId)?.recordedAt||'')<=item.recordedAt)newest.set(item.sourceId,item);
  return evidence.filter(item=>item.source!=='jira'||newest.get(item.sourceId)===item);
}

/** One update per person, task and day. A later one that day replaces the numbers and adds the notes. */
function contribute(state,project,task,actor,{progressPercent,remainingHours,note,blocker,completion}){
  const date=todayOf(state),same=project.contributions.find(item=>item.date===date&&item.employeeId===actor.id&&item.jiraIssueKey===task.key);
  const entry=same||{contributionId:`C-${randomUUID()}`,projectId:project.projectId,employeeId:actor.id,jiraIssueKey:task.key,date,completedWork:[],blockers:[],evidenceReferences:task.source.url?[task.source.url]:[]};
  if(progressPercent!==undefined)entry.progressPercent=progressPercent;
  if(remainingHours!==undefined)entry.remainingEffortHours=remainingHours;
  if(note)entry.completedWork.push(note);
  if(blocker)entry.blockers.push(blocker);
  if(completion)entry.completion=true;
  if(!same)project.contributions.push(entry);
}

function finish(state,project,task,actor,now){
  Object.assign(task,{status:'done',actualStart:task.actualStart||todayOf(state),actualFinish:todayOf(state),remainingHours:0,updatedAt:now});
  for(const blocker of project.blockers)if(blocker.taskId===task.taskId)blocker.resolved=true;
  contribute(state,project,task,actor,{progressPercent:100,remainingHours:0,note:`Finished ${task.title}`,completion:true});
  noteEvidence(state,project,task,'Done',actor,now);
}
function reopen(state,project,task,actor,now){
  Object.assign(task,{status:'in_progress',actualFinish:null,remainingHours:null,updatedAt:now});
  project.contributions=project.contributions.filter(item=>!(item.completion&&item.jiraIssueKey===task.key));
  noteEvidence(state,project,task,'In Progress',actor,now);
}
/** After an employee saves commitments, carries finished and reopened work over to the linked project tasks. */
export function carryStatus(state,before,actor,now){
  const earlier=new Map(before.map(item=>[item.commitmentId,item.status]));
  for(const commitment of state.tasks){
    if(commitment.assigneeId!==actor.id||(earlier.get(commitment.commitmentId)??'open')===commitment.status)continue;
    const project=projectOf(state,commitment.projectId),task=taskOf(state,commitment);
    if(!task||!task.assigneeIds.includes(actor.id))continue;
    const all=linkedTo(state,project.projectId,task.taskId).filter(item=>task.assigneeIds.includes(item.assigneeId)&&item.confirmationStatus!=='rejected');
    if(commitment.status==='completed'){commitment.blocker=null;if(task.status!=='done'&&all.every(item=>item.status==='completed'))finish(state,project,task,actor,now);}
    else if(task.status==='done')reopen(state,project,task,actor,now);
  }
  return state;
}

/** Fields the server or a project lead owns. A saved workspace can never change them. */
const serverFields=['taskId','managedBy','progressPercent','remainingHours','blocker','correctiveFor'];
const leadFields=['title','description','projectId','jiraIssueKey','assigneeId','dueDate','priority'];
export function guardIncoming(state,incoming,identity){
  const current=new Map(state.tasks.map(item=>[item.commitmentId,item]));
  const open=projectId=>!projectId||identity.projects.has(projectId)||!projectOf(state,projectId);
  const accepted=[];
  for(const input of incoming){
    const known=current.get(input.commitmentId);
    // An old copy of a task that somebody has changed since must not undo that change.
    if(known&&(JSON.stringify(known)===JSON.stringify(input)||String(input.updatedAt||'')<String(known.updatedAt||'')))continue;
    if(!known&&input.commitmentId.startsWith('task:'))throw fail('This task does not exist.',404);
    if(!open(input.projectId)||known&&!open(known.projectId))throw fail('You are not a member of this project.',403);
    const next={...input};
    for(const field of serverFields){if(known?.[field]===undefined)delete next[field];else next[field]=known[field];}
    if(known?.managedBy){
      if(leadFields.some(field=>(known[field]??null)!==(input[field]??null)&&!(field==='jiraIssueKey'&&!known.jiraIssueKey)))throw fail('Your project lead sets the owner, date and priority of this task. Request clarification instead.',403);
      next.history=known.history;next.sourceReference=known.sourceReference;next.meetingId=known.meetingId;
    }
    accepted.push(next);
  }
  return accepted;
}

export function recordProgress(state,actor,input,now){
  const commitment=state.tasks.find(item=>item.commitmentId===input.commitmentId);
  if(!commitment||commitment.assigneeId!==actor.id)throw fail('This task is not assigned to you.',404);
  if(commitment.confirmationStatus!=='confirmed')throw fail('Confirm the task first.',409);
  if(commitment.status==='completed')throw fail('Reopen the task to report more progress.',409);
  const {progressPercent,remainingHours}=input;
  if(progressPercent!==undefined&&!(Number.isInteger(progressPercent)&&progressPercent>=0&&progressPercent<=100))throw fail('Progress must be a whole number from 0 to 100.');
  if(remainingHours!==undefined&&!(typeof remainingHours==='number'&&remainingHours>=0&&remainingHours<=2000))throw fail('Hours left must be from 0 to 2000.');
  const text=(value,label)=>{if(value===undefined||value===null)return value;if(typeof value!=='string'||value.length>500)throw fail(`${label} can be up to 500 characters.`);return value.trim();};
  const note=text(input.note,'The note'),blocker=text(input.blocker,'The blocker');
  if(blocker==='')throw fail('Say what is blocking you.');
  if(progressPercent===undefined&&remainingHours===undefined&&!note&&blocker===undefined)throw fail('Add progress, a note or a blocker.');
  if(progressPercent!==undefined)commitment.progressPercent=progressPercent;
  if(remainingHours!==undefined)commitment.remainingHours=remainingHours;
  if(blocker!==undefined)commitment.blocker=blocker===null?null:{description:blocker,reportedAt:now};
  commitment.updatedAt=now;
  const project=projectOf(state,commitment.projectId),task=taskOf(state,commitment);
  if(!task||!task.assigneeIds.includes(actor.id))return state;
  if(blocker!==undefined){
    for(const item of project.blockers)if(item.taskId===task.taskId&&!item.resolved&&(blocker===null||item.reportedBy===actor.id))item.resolved=true;
    if(blocker)project.blockers.push({blockerId:`BLK-${randomUUID()}`,taskId:task.taskId,description:blocker,ownerName:actor.name,reportedBy:actor.id,expectedResolution:null,resolved:false,source:sourceFor(task.key,`${task.key} ${task.title}`,now)});
  }
  if(progressPercent!==undefined||remainingHours!==undefined||note||blocker)contribute(state,project,task,actor,{progressPercent,remainingHours,note,blocker});
  if(remainingHours!==undefined)task.remainingHours=remainingHours;
  if(progressPercent>0&&task.status==='todo'){Object.assign(task,{status:'in_progress',actualStart:todayOf(state)});noteEvidence(state,project,task,'In Progress',actor,now);}
  task.updatedAt=now;
  return state;
}

function person(project,userId){
  const found=project.people.find(item=>item.personId===userId);
  if(!found)throw fail('Choose someone who works on this project.',400);
  return found;
}
const history=(actor,commitment,now,text,instructionType,extra)=>({
  meetingId:commitment.meetingId||'',sourceReference:`${actor.name}, project lead`,date:now,text,instructionType,assigneeId:commitment.assigneeId,assigneeName:commitment.assigneeName,dueDate:commitment.dueDate,priority:commitment.priority,...extra,
});
function assignment(project,task,actor,now){
  const owner=person(project,task.assigneeIds[0]);
  return {
    commitmentId:`task:${project.projectId}:${task.taskId}`,taskId:task.taskId,projectId:project.projectId,jiraIssueKey:task.source.source==='jira'?task.key:null,assigneeId:owner.personId,assigneeName:owner.name,
    // Owned by the project, so an earlier assignee does not keep seeing it.
    originEmployeeId:`project:${project.projectId}`,managedBy:actor.id,title:task.title,description:task.title,dueDate:task.plannedFinish,priority:null,status:'open',meetingId:'',sourceReference:`Assigned by ${actor.name}`,
    createdAt:now,updatedAt:now,confirmationStatus:'pending',conflictFlags:[],history:[],
  };
}
export function createTask(state,project,actor,input,now){
  const owner=person(project,input.assigneeId);
  let number=project.tasks.length+1;
  while(project.tasks.some(item=>item.key===`${project.key}-L${number}`))number++;
  const key=`${project.key}-L${number}`,today=todayOf(state),start=input.dueDate<today?input.dueDate:today;
  // "L" marks a task made here. It gets a real Jira key only when it is synchronized.
  const task={taskId:key,key,title:input.title,status:'todo',team:owner.team,assigneeIds:[owner.personId],estimateHours:input.estimateHours,remainingHours:null,spentHours:null,progressPercent:null,plannedStart:start,plannedFinish:input.dueDate,actualStart:null,actualFinish:null,updatedAt:now,source:sourceFor(key,`${key} ${input.title}`,now)};
  project.tasks.push(task);
  const milestone=project.milestones.find(item=>item.milestoneId===input.milestoneId);
  if(milestone)milestone.taskIds.push(key);
  state.tasks.push({...assignment(project,task,actor,now),priority:input.priority,...(input.correctiveFor?{correctiveFor:input.correctiveFor}:{})});
  return task;
}
export function changeTask(state,project,actor,taskId,input,now){
  const task=project.tasks.find(item=>item.taskId===taskId);
  if(!task)throw fail('Task not found.',404);
  if(task.status==='done'||task.status==='deferred')throw fail('Finished and deferred tasks cannot be reassigned.',409);
  const previousId=task.assigneeIds[0],previous=project.people.find(item=>item.personId===previousId);
  let commitment=linkedTo(state,project.projectId,taskId).find(item=>!previousId||item.assigneeId===previousId);
  const changes=[];
  if(input.assigneeId!==undefined&&input.assigneeId!==previousId){
    const owner=person(project,input.assigneeId);
    Object.assign(task,{assigneeIds:[owner.personId],team:owner.team});
    changes.push(`owner ${previous?.name||'nobody'} to ${owner.name}`);
    if(commitment){
      Object.assign(commitment,{assigneeId:owner.personId,assigneeName:owner.name,confirmationStatus:'pending',originEmployeeId:`project:${project.projectId}`});
      commitment.history.push(history(actor,commitment,now,`Reassigned to ${owner.name}`,'delegation',{previousAssigneeId:previousId||null,previousAssigneeName:previous?.name}));
    }
  }
  if(!commitment&&task.assigneeIds.length){commitment=assignment(project,task,actor,now);state.tasks.push(commitment);}
  if(input.dueDate!==undefined&&input.dueDate!==(commitment?.dueDate??task.plannedFinish)){
    changes.push(`due date ${commitment?.dueDate||task.plannedFinish||'none'} to ${input.dueDate}`);
    const previousDueDate=commitment?.dueDate??null;
    task.plannedFinish=input.dueDate;
    if(!task.plannedStart||task.plannedStart>input.dueDate)task.plannedStart=input.dueDate;
    if(commitment){commitment.dueDate=input.dueDate;commitment.history.push(history(actor,commitment,now,`New due date ${input.dueDate}`,'deadline-revision',{previousDueDate}));}
  }
  if(input.priority!==undefined&&commitment&&input.priority!==commitment.priority){changes.push(`priority ${commitment.priority||'none'} to ${input.priority}`);commitment.priority=input.priority;}
  if(!changes.length)throw fail('Nothing was changed.');
  task.updatedAt=now;
  // A change answers an open question, so the employee is asked to confirm again.
  if(commitment)Object.assign(commitment,{managedBy:actor.id,updatedAt:now,...(commitment.confirmationStatus==='clarification'?{confirmationStatus:'pending'}:{})});
  return {task,changes};
}
export const cleanPriority=value=>{if(value===null||priorities.includes(value))return value;throw fail('Choose a valid priority.');};
export const cleanDate=(value,label='Date')=>{if(isDate(value))return value;throw fail(`${label} must be a valid date.`);};

/** Approving a change is the only way a new baseline version appears. Older versions stay as they were. */
export function decideChange(state,project,actor,changeId,decision,note,now){
  const drift=state.drift?.[project.projectId],change=drift?.changeRequests.find(item=>item.id===changeId);
  if(!change)throw fail('Change request not found.',404);
  if(change.approvalId)throw fail('This change request was already decided.',409);
  const previous=drift.baselines.reduce((a,b)=>a.version>b.version?a:b);
  if(!previous.entries.some(item=>item.criterionId===change.criterionId))throw fail('This change is about something that is not in the current baseline.',409);
  const approval={id:`APR-${randomUUID()}`,projectId:project.projectId,targetType:'change',targetId:change.id,decision,approver:{id:actor.id,displayName:actor.name},decidedAt:now,...(note?{note}:{})};
  drift.approvals.push(approval);change.approvalId=approval.id;
  if(decision==='rejected')return null;
  const entries=change.kind==='modify'
    ?previous.entries.map(item=>item.criterionId===change.criterionId?{...item,text:change.proposedText,approvalId:approval.id}:item)
    :previous.entries.filter(item=>item.criterionId!==change.criterionId);
  if(!entries.length)throw fail('A baseline needs at least one criterion.',409);
  const version={projectId:project.projectId,version:previous.version+1,previousVersion:previous.version,createdAt:now,createdBy:`${actor.name} (project lead)`,cause:'approved_change',changeRequestId:change.id,entries};
  drift.baselines.push(version);
  return version;
}

const shared=['commitmentId','projectId','assigneeId','title','description','dueDate','priority','status','sourceReference','confirmationStatus','updatedAt'];
/** What a lead may read about a project. Transcripts and private notes are not part of it. */
export function leadView(state,projectId){
  const project=projectOf(state,projectId),all=state.tasks.filter(item=>item.projectId===projectId);
  const pick=item=>({...Object.fromEntries(shared.map(field=>[field,item[field]??null])),jiraIssueKey:project.tasks.find(task=>task.taskId===item.taskId)?.key??item.jiraIssueKey??null});
  return {
    ...project,asOf:todayOf(state),
    commitments:all.filter(item=>!item.commitmentId.startsWith('task:')).map(pick),
    assignments:all.filter(item=>item.taskId&&item.confirmationStatus!=='rejected').map(item=>({taskId:item.taskId,assigneeId:item.assigneeId,priority:item.priority,dueDate:item.dueDate,confirmationStatus:item.confirmationStatus,correctiveFor:item.correctiveFor||null})),
  };
}
export function driftView(state,projectId){
  const drift=state.drift?.[projectId];
  return drift?{...drift,evidence:currentEvidence(drift.evidence)}:null;
}
