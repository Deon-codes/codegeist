import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';

const folder=await mkdtemp(resolve(tmpdir(),'chronosync-access-'));
const secret=()=>randomBytes(12).toString('hex');
const lead={email:'lead@example.test',password:secret()},employee={email:'employee@example.test',password:secret()};
Object.assign(process.env,{
  CHRONOSYNC_DATA_DIR:folder,CHRONOSYNC_DEMO_MODE:'true',GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REDIRECT_URI:'http://127.0.0.1:5175/api/google/callback',
  CHRONOSYNC_DEMO_LEAD_EMAIL:lead.email,CHRONOSYNC_DEMO_LEAD_PASSWORD:lead.password,CHRONOSYNC_DEMO_EMPLOYEE_EMAIL:employee.email,CHRONOSYNC_DEMO_EMPLOYEE_PASSWORD:employee.password,
});
const {handleRequest}=await import('../app-api.js');
const {accounts,createInvitation}=await import('../auth.js');
const {seedDemo}=await import('../demo-seed.js');
const {handleApi}=await import('../backend.js');
const NORTHWIND='proj-onboarding-portal',MERIDIAN='proj-data-portal',origin='http://127.0.0.1:5176';
let server,base;
before(async()=>{
  await seedDemo();
  server=createServer((req,res)=>handleRequest(req,res,new URL(req.url,'http://127.0.0.1')));
  await new Promise(done=>server.listen(0,'127.0.0.1',done));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{server.close();await rm(folder,{recursive:true,force:true});});

async function call(path,{method='GET',body,cookie,headers={}}={}){
  const response=await fetch(`${base}/api/${path}`,{method,redirect:'manual',headers:{...(method==='GET'?{}:{Origin:origin,'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
  const text=await response.text();
  return {status:response.status,body:text?JSON.parse(text):null,cookie:response.headers.getSetCookie().find(item=>item.startsWith('chronosync_auth=')),headers:response.headers};
}
async function signIn(account){const result=await call('auth/login',{method:'POST',body:account});assert.equal(result.status,200,JSON.stringify(result.body));return result.cookie.split(';')[0];}
const save=async(cookie,change)=>{const {body}=await call('workspace',{cookie});change(body.tasks);return call('workspace',{method:'PUT',cookie,body:{meetings:body.meetings,tasks:body.tasks}});};
const newer=()=>new Date(Date.now()+5).toISOString();

test('passwords are hashed and the session cookie is protected',async()=>{
  const result=await call('auth/login',{method:'POST',body:{...lead,email:' LEAD@example.test '}});
  assert.equal(result.status,200);
  assert.match(result.cookie,/HttpOnly/);assert.match(result.cookie,/SameSite=Lax/);
  const files=await Promise.all(['accounts.json','sessions.json'].map(name=>readFile(resolve(folder,name),'utf8')));
  const token=result.cookie.split(';')[0].split('=')[1];
  assert.ok(files.every(text=>!text.includes(lead.password)&&!text.includes(token)));
  assert.match(files[0],/scrypt\$65536\$8\$2\$/);
});
test('wrong passwords, unknown people and people without a password get the same answer',async()=>{
  const wrong=await call('auth/login',{method:'POST',body:{email:lead.email,password:'not the password'}});
  const unknown=await call('auth/login',{method:'POST',body:{email:'nobody@example.test',password:'not the password'}});
  assert.equal(wrong.status,401);assert.deepEqual(wrong.body,unknown.body);
  assert.equal((await call('auth/login',{method:'POST',body:{email:'not an email',password:'x'}})).status,400);
});
test('sessions persist between requests and end at logout',async()=>{
  const cookie=await signIn(lead);
  assert.equal((await call('auth/me',{cookie})).body.user.name,'Maya Chen');
  assert.equal((await call('auth/me',{cookie})).status,200);
  assert.match((await call('auth/logout',{method:'POST',cookie})).cookie,/Max-Age=0/);
  assert.equal((await call('auth/me',{cookie})).status,401);
});
test('expired and idle sessions stop working',async()=>{
  const {jsonFile}=await import('../storage.js'),store=jsonFile('sessions.json',()=>({sessions:[]}));
  for(const change of [item=>{item.expiresAt=Date.now()-1;},item=>{item.lastSeen=Date.now()-3*60*60*1000;}]){
    const cookie=await signIn(employee);
    await store.mutate(data=>change(data.sessions.at(-1)));
    assert.equal((await call('auth/me',{cookie})).body.code,'signed_out');
  }
});
test('nothing is readable without signing in',async()=>{
  for(const path of ['auth/me','workspace','workspace/revision','lead/projects','lead/audit','notifications/settings','spaces','page?id=1','jira/matches?id=a','transcriptions/00000000-0000-0000-0000-000000000000','google/watches','connect','google/connect'])
    assert.equal((await call(path)).status,401,path);
  for(const path of ['workspace/tasks/progress','workspace/meetings/process','transcriptions','jira/sync','disconnect','demo/meeting-intelligence'])
    assert.equal((await call(path,{method:'POST',body:{}})).status,401,path);
  const status=(await call('session')).body;
  assert.equal(status.jira,false);assert.equal(status.google,false);
});
test('changes from another site are refused, also with a valid cookie',async()=>{
  const cookie=await signIn(lead);
  for(const headers of [{Origin:'https://example.invalid'},{Origin:'http://127.0.0.1:9999'},{Origin:''}]){
    assert.equal((await call('auth/logout',{method:'POST',cookie,headers})).status,403);
    assert.equal((await call(`lead/projects/${NORTHWIND}/deadline`,{method:'POST',cookie,headers,body:{date:'2027-01-06',reason:'x'}})).status,403);
  }
  assert.equal((await call('google/connect',{cookie,headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  assert.equal((await call('auth/me',{cookie})).status,200);
});
test('each role gets its own workspaces, projects and permissions',async()=>{
  const mine=(await call('auth/me',{cookie:await signIn(lead)})).body,theirs=(await call('auth/me',{cookie:await signIn(employee)})).body;
  assert.equal(mine.user.role,'PROJECT_LEAD');assert.deepEqual(mine.workspaces,['lead','employee']);
  assert.equal(mine.projects.length,4);assert.deepEqual([...mine.managedProjectIds].sort(),['proj-billing-migration','proj-mobile-refresh',NORTHWIND]);
  assert.equal(theirs.user.role,'EMPLOYEE');assert.deepEqual(theirs.workspaces,['employee']);
  assert.deepEqual(theirs.managedProjectIds,[]);assert.ok(!theirs.permissions.includes('tasks:manage'));
  assert.ok(!JSON.stringify([mine,theirs]).includes('scrypt'));
});
test('an employee cannot use any project lead endpoint',async()=>{
  const cookie=await signIn(employee);
  assert.equal((await call('lead/projects',{cookie})).status,403);
  assert.equal((await call('lead/audit',{cookie})).status,403);
  const attempts=[['tasks',{title:'x',assigneeId:'sam',dueDate:'2026-12-24',estimateHours:1}],['deadline',{date:'2027-02-01',reason:'x'}],['changes/CHG-02',{decision:'approved'}],['invitations',{email:'a@example.test',name:'A',team:'QA'}]];
  for(const [path,body] of attempts)assert.equal((await call(`lead/projects/${NORTHWIND}/${path}`,{method:'POST',cookie,body})).status,403,path);
  assert.equal((await call(`lead/projects/${NORTHWIND}/tasks/ONB-105`,{method:'PATCH',cookie,body:{assigneeId:'sam'}})).status,403);
});
test('a lead only sees and changes projects they lead',async()=>{
  const cookie=await signIn(lead),{projects,drift}=(await call('lead/projects',{cookie})).body;
  assert.ok(!projects.some(item=>item.projectId===MERIDIAN));assert.ok(drift[NORTHWIND]);
  assert.ok(!JSON.stringify(projects).includes('transcript'));
  for(const id of [MERIDIAN,'proj-does-not-exist'])for(const [path,method,body] of [['deadline','POST',{date:'2027-02-01',reason:'x'}],['tasks/MER-1','PATCH',{dueDate:'2027-01-20'}],['tasks','POST',{}]]){
    const result=await call(`lead/projects/${id}/${path}`,{method,cookie,body});
    assert.equal(result.status,403);assert.equal(result.body.error,'You do not lead this project.');
  }
  assert.equal((await call(`lead/projects/${NORTHWIND}/tasks/ONB-105`,{method:'PATCH',cookie,body:{assigneeId:'ravi'}})).status,400,'someone from another project');
});
test('the employee workspace holds only that person\'s own work',async()=>{
  const {body}=await call('workspace',{cookie:await signIn(employee)});
  assert.equal(body.employee.accountId,'sam');
  assert.deepEqual(body.projects.map(item=>item.id),[NORTHWIND]);
  assert.ok(body.tasks.length>=3&&body.tasks.every(item=>item.assigneeId==='sam'));
  assert.ok(body.members.every(item=>item.projectIds.every(id=>id===NORTHWIND)));
  assert.deepEqual(body.meetings.map(item=>item.meetingId),['M-31']);
});
test('a role or membership sent by the browser is ignored',async()=>{
  const signedIn=await call('auth/login',{method:'POST',body:{...employee,role:'PROJECT_LEAD',managed:[NORTHWIND]}}),cookie=signedIn.cookie.split(';')[0];
  assert.equal((await call('auth/me',{cookie,headers:{'X-Role':'PROJECT_LEAD'}})).body.user.role,'EMPLOYEE');
  await call('workspace',{method:'PUT',cookie,body:{meetings:[],tasks:[],role:'PROJECT_LEAD',employee:{accountId:'maya'}}});
  assert.equal((await call('lead/projects',{cookie})).status,403);
  for(const path of ['auth/register','auth/role'])assert.equal((await call(path,{method:'POST',cookie,body:{role:'PROJECT_LEAD'}})).status,404);
});
test('employees cannot rewrite what a lead decided, or touch other people\'s tasks',async()=>{
  const cookie=await signIn(employee),managed='task:proj-onboarding-portal:ONB-101';
  const changed=await save(cookie,tasks=>Object.assign(tasks.find(item=>item.commitmentId===managed),{dueDate:'2027-06-01',updatedAt:newer()}));
  assert.equal(changed.status,403);
  // A known ID of someone else's task, an invented assignment, and another project.
  const forged=(id,extra)=>tasks=>tasks.push({...tasks[0],commitmentId:id,managedBy:undefined,assigneeId:'sam',originEmployeeId:'sam',updatedAt:newer(),...extra});
  assert.equal((await save(cookie,forged('task:proj-onboarding-portal:ONB-105',{status:'completed'}))).status,403);
  assert.equal((await save(cookie,forged('task:proj-onboarding-portal:ONB-999'))).status,404);
  assert.equal((await save(cookie,forged('mine:1',{projectId:MERIDIAN}))).status,403);
  assert.equal((await save(cookie,forged('mine:2',{assigneeId:'ravi',confirmationStatus:'pending'}))).status,403);
  // Naming someone else's issue, or claiming a task link, must not finish their work.
  assert.equal((await save(cookie,forged('mine:3',{jiraIssueKey:'ONB-105',taskId:'ONB-105',status:'completed',confirmationStatus:'confirmed'}))).status,200);
  assert.equal((await call('workspace/tasks/progress',{method:'POST',cookie,body:{commitmentId:'task:proj-onboarding-portal:ONB-105',progressPercent:100}})).status,404);
  const project=(await call('lead/projects',{cookie:await signIn(lead)})).body.projects.find(item=>item.projectId===NORTHWIND);
  assert.equal(project.tasks.find(item=>item.key==='ONB-105').status,'in_progress');
});
test('an employee\'s progress, blocker and completion reach the lead\'s data and the drift evidence',async()=>{
  const worker=await signIn(employee),manager=await signIn(lead);
  const view=async()=>{const {projects,drift}=(await call('lead/projects',{cookie:manager})).body;return {project:projects.find(item=>item.projectId===NORTHWIND),drift:drift[NORTHWIND]};};
  const report=body=>call('workspace/tasks/progress',{method:'POST',cookie:worker,body:{commitmentId:'M-31:2',...body}});
  assert.equal((await report({progressPercent:101})).status,400);assert.equal((await report({})).status,400);
  assert.equal((await report({progressPercent:75,remainingHours:20,note:'Token refresh works',blocker:'Waiting for the security review'})).status,200);
  let {project}=await view();
  const update=project.contributions.find(item=>item.jiraIssueKey==='ONB-120'&&item.date==='2026-12-22');
  assert.equal(update.progressPercent,75);assert.equal(update.remainingEffortHours,20);assert.deepEqual(update.completedWork,['Token refresh works']);
  assert.ok(project.blockers.some(item=>item.taskId==='ONB-120'&&!item.resolved&&item.ownerName==='Sam Okoye'));
  await report({blocker:null});
  assert.ok((await view()).project.blockers.filter(item=>item.taskId==='ONB-120').every(item=>item.resolved));
  assert.equal((await save(worker,tasks=>Object.assign(tasks.find(item=>item.commitmentId==='M-31:2'),{status:'completed',updatedAt:newer()}))).status,200);
  const done=await view();
  assert.equal(done.project.tasks.find(item=>item.key==='ONB-120').status,'done');
  assert.equal(done.drift.evidence.find(item=>item.sourceId==='ONB-120').metadata.status,'Done');
  await save(worker,tasks=>Object.assign(tasks.find(item=>item.commitmentId==='M-31:2'),{status:'open',updatedAt:newer()}));
  assert.equal((await view()).project.tasks.find(item=>item.key==='ONB-120').status,'in_progress');
});
test('a lead\'s assignment appears for the employee, keeps its evidence, and is audited',async()=>{
  const worker=await signIn(employee),manager=await signIn(lead);
  const created=await call(`lead/projects/${NORTHWIND}/tasks`,{method:'POST',cookie:manager,body:{title:'Add login rate limits',assigneeId:'sam',dueDate:'2026-12-24',priority:'high',estimateHours:6}});
  assert.equal(created.status,200);
  const mine=async()=>(await call('workspace',{cookie:worker})).body.tasks,id=`task:${NORTHWIND}:${created.body.taskId}`;
  const task=(await mine()).find(item=>item.commitmentId===id);
  assert.equal(task.confirmationStatus,'pending');assert.equal(task.jiraIssueKey,null);
  // Accepting it works with the same steps as a commitment from a meeting.
  assert.equal((await save(worker,tasks=>Object.assign(tasks.find(item=>item.commitmentId===id),{confirmationStatus:'confirmed',updatedAt:newer()}))).status,200);
  const moved=await call(`lead/projects/${NORTHWIND}/tasks/ONB-120`,{method:'PATCH',cookie:manager,body:{assigneeId:'lena',dueDate:'2026-12-29'}});
  assert.equal(moved.status,200);
  assert.ok(!(await mine()).some(item=>item.commitmentId==='M-31:2'));
  const state=(await call('lead/projects',{cookie:manager})).body.projects.find(item=>item.projectId===NORTHWIND),commitment=state.commitments.find(item=>item.commitmentId==='M-31:2');
  assert.equal(commitment.assigneeId,'lena');assert.equal(commitment.sourceReference,'Standup, 21 Dec');assert.equal(commitment.jiraIssueKey,'ONB-120');
  const trail=(await call('lead/audit',{cookie:manager})).body;
  assert.ok(trail.some(item=>item.action==='Task changed'&&item.target==='ONB-120'&&item.actorName==='Maya Chen'&&/Sam Okoye to Lena Fischer/.test(item.details)));
});
test('approving a change creates the next baseline once and keeps the old ones',async()=>{
  const cookie=await signIn(lead),path=`lead/projects/${NORTHWIND}/changes/CHG-02`;
  assert.equal((await call(path,{method:'POST',cookie,body:{decision:'maybe'}})).status,400);
  assert.equal((await call(path,{method:'POST',cookie,body:{decision:'approved',note:'Agreed with Priya'}})).body.version,3);
  assert.equal((await call(path,{method:'POST',cookie,body:{decision:'rejected'}})).status,409);
  const {baselines}=(await call('lead/projects',{cookie})).body.drift[NORTHWIND];
  assert.deepEqual(baselines.map(item=>[item.version,item.entries.length]),[[1,9],[2,8],[3,7]]);
});
test('invitations decide the role and projects, work once, and cannot create a lead',async()=>{
  const manager=await signIn(lead),path=`lead/projects/${NORTHWIND}/invitations`,person={email:'new@example.test',name:'New Person',team:'QA'};
  assert.equal((await call(path,{method:'POST',cookie:manager,body:{...person,role:'PROJECT_LEAD'}})).status,403);
  const {link}=(await call(path,{method:'POST',cookie:manager,body:person})).body,token=link.split('/').at(-1),password=secret();
  assert.equal((await call('auth/invitation',{method:'POST',body:{token}})).body.role,'EMPLOYEE');
  assert.equal((await call('auth/invitation/accept',{method:'POST',body:{token,password:'short'}})).status,400);
  const joined=await call('auth/invitation/accept',{method:'POST',body:{token,password,role:'PROJECT_LEAD',memberships:[{projectId:MERIDIAN,access:'lead'}]}}),cookie=joined.cookie.split(';')[0];
  const me=(await call('auth/me',{cookie})).body;
  assert.equal(me.user.role,'EMPLOYEE');assert.deepEqual(me.projects.map(item=>item.id),[NORTHWIND]);
  assert.equal((await call('auth/invitation/accept',{method:'POST',body:{token,password}})).status,404);
  assert.deepEqual((await call('workspace',{cookie})).body.tasks,[]);
});
test('a changed role applies at once, and a reset signs the person out everywhere',async()=>{
  const cookie=await signIn(lead);
  await accounts.mutate(data=>{data.users.find(item=>item.id==='maya').role='EMPLOYEE';});
  assert.equal((await call('lead/projects',{cookie})).status,403);
  await accounts.mutate(data=>{data.users.find(item=>item.id==='maya').role='PROJECT_LEAD';});
  assert.equal((await call('lead/projects',{cookie})).status,200);
  const token=await createInvitation({email:lead.email,name:'Maya Chen',role:'PROJECT_LEAD',memberships:[],createdBy:'server',userId:'maya'});
  lead.password=secret();
  assert.equal((await call('auth/invitation/accept',{method:'POST',body:{token,password:lead.password}})).status,200);
  assert.equal((await call('auth/me',{cookie})).status,401);await signIn(lead);
});
test('Google sign-in needs an existing account, asks for no integration access, and leaks nothing between people',async t=>{
  const real=globalThis.fetch;t.after(()=>{globalThis.fetch=real;});
  let profile;
  globalThis.fetch=async(url,options)=>{
    const target=String(url);
    if(target.startsWith(base))return real(url,options);
    if(target.includes('/token'))return Response.json({access_token:'t',expires_in:3600,scope:'openid profile https://www.googleapis.com/auth/meetings.space.readonly'});
    return Response.json(profile);
  };
  // The registered callback runs on port 5175, so these two calls go straight to the handler with that host.
  const direct=(path,cookie='')=>new Promise((done,reject)=>{const out={setHeader(){},writeHead(status,headers){out.status=status;out.headers=headers;},end(){done(out);}};handleRequest({method:'GET',headers:{host:'127.0.0.1:5175',cookie},socket:{}},out,new URL(path,'http://127.0.0.1:5175')).catch(reject);});
  const run=async(start,cookie='')=>{
    const begun=await direct(start,cookie),location=new URL(begun.headers.Location),oauth=begun.headers['Set-Cookie'].split(';')[0];
    return {scope:location.searchParams.get('scope'),result:await direct(`/api/google/callback?state=${location.searchParams.get('state')}&code=c`,`${cookie}; ${oauth}`)};
  };
  profile={sub:'g-1',email:'stranger@gmail.com',email_verified:true};
  const stranger=await run('/api/auth/google');
  assert.equal(stranger.scope,'openid email profile');assert.match(stranger.result.headers.Location,/#\/login\?error=No%20ChronoSync%20account/);
  profile={sub:'g-2',email:employee.email,email_verified:true};
  assert.match((await run('/api/auth/google')).result.headers.Location,/error=/,'Google does not vouch for this address');
  profile={...profile,hd:'example.test'};
  const known=(await run('/api/auth/google')).result.headers['Set-Cookie'].find(item=>item.startsWith('chronosync_auth')).split(';')[0];
  assert.equal((await call('auth/me',{cookie:known})).body.user.id,'sam');
  assert.equal((await call('session',{cookie:known})).body.google,false,'signing in does not connect Meet');
  // Sam connects Meet. Maya then signs in with the same browser.
  const meet=(await run('/api/google/connect',known)).result.headers['Set-Cookie'][0].split(';')[0];
  assert.equal((await call('session',{cookie:`${known}; ${meet}`})).body.google,true);
  const maya=await signIn(lead);
  assert.equal((await call('session',{cookie:`${maya}; ${meet}`})).body.google,false);
  assert.equal((await call('google/watches',{cookie:`${maya}; ${meet}`})).status,401);
});
test('demo accounts stop working when demo mode is off, and demo mode refuses production',async()=>{
  const cookie=await signIn(lead);
  process.env.CHRONOSYNC_DEMO_MODE='false';
  assert.equal((await call('auth/me',{cookie})).status,401);
  assert.equal((await call('auth/login',{method:'POST',body:lead})).status,401);
  process.env.CHRONOSYNC_DEMO_MODE='true';
  await assert.rejects(seedDemo({...process.env,NODE_ENV:'production'}),/production/);
});
test('repeated wrong passwords are blocked, also when sent at the same time',async()=>{
  const results=await Promise.all(Array.from({length:8},()=>call('auth/login',{method:'POST',body:{email:'target@example.test',password:'guess'}})));
  assert.equal(results.filter(item=>item.status===401).length,5);
  const blocked=results.find(item=>item.status===429);
  assert.ok(Number(blocked.headers.get('retry-after'))>0);
});
test('the inner API never treats a person\'s cookie as proof on its own',async()=>{
  let status;await handleApi({method:'GET',headers:{cookie:await signIn(lead)}},{setHeader(){},writeHead(code){status=code;},end(){}},new URL('http://127.0.0.1/api/workspace'));
  assert.equal(status,401);
});
