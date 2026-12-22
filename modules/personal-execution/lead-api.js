import {createHash} from 'node:crypto';
import {accounts,cleanEmail,cleanText,createInvitation,EMPLOYEE,fail,PROJECT_LEAD} from './auth.js';
import {audit,readAudit} from './storage.js';
import {appSession,mutateShared,readShared} from './backend.js';
import {appUrl} from './origins.js';
import {changeTask,cleanDate,cleanPriority,createTask,decideChange,driftView,leadView,projectOf} from './project-state.js';

const revisionOf=state=>createHash('sha256').update(JSON.stringify(state)).digest('hex');

/** Everything under /api/lead. Checked here on the server for every call, whatever the page shows. */
export async function handleLead(req,path,readBody,identity){
  const {user,managed}=identity;
  if(user.role!==PROJECT_LEAD)throw fail('Only project leads can use this.',403,'forbidden');
  const session=appSession(identity),actor={id:user.id,name:user.name},now=new Date().toISOString();
  if(path==='/api/lead/projects'&&req.method==='GET'){
    const state=await readShared(session),ids=[...managed].filter(id=>projectOf(state,id));
    const visible={projects:ids.map(id=>leadView(state,id)),drift:Object.fromEntries(ids.flatMap(id=>{const drift=driftView(state,id);return drift?[[id,drift]]:[];}))};
    return {revision:revisionOf(visible),...visible};
  }
  if(path==='/api/lead/audit'&&req.method==='GET')return (await readAudit()).filter(item=>managed.has(item.projectId)).reverse().slice(0,200);

  const match=/^\/api\/lead\/projects\/([\w-]+)\/(tasks|deadline|changes|invitations)(?:\/([\w.-]+))?$/.exec(path);
  if(!match)throw fail('Endpoint not found.',404);
  const [,projectId,area,target]=match;
  // The same answer for a project that belongs to someone else and one that does not exist.
  if(!managed.has(projectId))throw fail('You do not lead this project.',403,'forbidden');
  const input=await readBody(req);
  const change=async apply=>{
    let result;
    await mutateShared(session,state=>{const project=projectOf(state,projectId);if(!project)throw fail('You do not lead this project.',403,'forbidden');result=apply(state,project);return state;});
    return result;
  };
  const record=(action,item,details)=>audit({actorId:user.id,actorName:user.name,projectId,action,target:item,details});

  if(area==='tasks'&&!target&&req.method==='POST'){
    const values={
      title:cleanText(input.title,'A title'),assigneeId:cleanText(input.assigneeId,'An owner'),dueDate:cleanDate(input.dueDate,'The due date'),priority:cleanPriority(input.priority??null),
      estimateHours:input.estimateHours,milestoneId:input.milestoneId,correctiveFor:input.correctiveFor===undefined?undefined:cleanText(input.correctiveFor,'The criterion',80),
    };
    if(!(typeof values.estimateHours==='number'&&values.estimateHours>0&&values.estimateHours<=2000))throw fail('The estimate must be more than 0 hours.');
    const task=await change((state,project)=>createTask(state,project,actor,values,now));
    await record(values.correctiveFor?'Corrective action added':'Task assigned',task.key,`${values.title}, due ${values.dueDate}${values.correctiveFor?`, for ${values.correctiveFor}`:''}`);
    return {taskId:task.taskId};
  }
  if(area==='tasks'&&target&&req.method==='PATCH'){
    const values={};
    if(input.assigneeId!==undefined)values.assigneeId=cleanText(input.assigneeId,'An owner');
    if(input.dueDate!==undefined)values.dueDate=cleanDate(input.dueDate,'The due date');
    if(input.priority!==undefined)values.priority=cleanPriority(input.priority);
    const {task,changes}=await change((state,project)=>changeTask(state,project,actor,target,values,now));
    await record('Task changed',task.key,changes.join('; '));
    return {changes};
  }
  if(area==='deadline'&&!target&&req.method==='POST'){
    const date=cleanDate(input.date,'The deadline'),reason=cleanText(input.reason,'A reason',500);
    const previous=await change((state,project)=>{
      const current=project.deadlines.filter(item=>item.approved).at(-1)?.date||null;
      if(current===date)throw fail('This is already the approved deadline.');
      project.deadlines.push({date,recordedAt:now,approved:true,approvedBy:user.name,reason,source:{evidenceId:`chronosync:deadline:${now}`,source:'chronosync',sourceId:project.key,title:`${project.name} deadline`,url:'',recordedAt:now}});
      return current;
    });
    await record('Deadline approved',date,`${previous?`Was ${previous}. `:''}${reason}`);
    return {};
  }
  if(area==='changes'&&target&&req.method==='POST'){
    if(!['approved','rejected'].includes(input.decision))throw fail('Approve or reject the change.');
    const note=input.note?cleanText(input.note,'The note',500):'';
    const version=await change((state,project)=>decideChange(state,project,actor,target,input.decision,note,now));
    await record(version?'Baseline change approved':'Baseline change rejected',target,`${version?`Created baseline v${version.version}. `:''}${note}`.trim());
    return {version:version?.version??null};
  }
  if(area==='invitations'&&!target&&req.method==='POST'){
    // Leads can only bring in employees. Another lead is added on the server with `npm run accounts`.
    if(input.role!==undefined&&input.role!==EMPLOYEE)throw fail('Project leads can only invite employees.',403,'forbidden');
    const email=cleanEmail(input.email),name=cleanText(input.name,'A name',100),team=cleanText(input.team,'A team',60);
    const existing=(await accounts.read()).users.find(item=>item.email===email&&item.active);
    let link=null;
    if(existing){
      const added=await accounts.mutate(data=>{
        if(data.memberships.some(item=>item.userId===existing.id&&item.projectId===projectId))return false;
        data.memberships.push({userId:existing.id,projectId,access:'member'});return true;
      });
      if(!added)throw fail('This person is already on the project.',409);
      await change((state,project)=>addPerson(project,existing));
    }else link=`${appUrl}/#/invite/${await createInvitation({email,name,team,role:EMPLOYEE,memberships:[{projectId,access:'member'}],createdBy:user.id})}`;
    await record(existing?'Person added':'Person invited',existing?.name||name,team);
    return {link};
  }
  throw fail('Endpoint not found.',404);
}
export function addPerson(project,user){
  if(!project.people.some(item=>item.personId===user.id))project.people.push({personId:user.id,name:user.name,team:user.team||'Team',hoursPerDay:8});
}
/** New members also join each project's team list, so work can be assigned to them. */
export async function joinProjects(user,memberships){
  await mutateShared(appSession({sessionId:'',user,projects:new Map(),members:[]}),state=>{for(const {projectId} of memberships){const project=projectOf(state,projectId);if(project)addPerson(project,user);}return state;});
}
