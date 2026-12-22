import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleApi,mergeSharedTasks,textFromAdf,visibleSharedTasks} from '../backend.js';

async function call(path,method='GET',headers={}){
  let status,body;const res={writeHead(code){status=code;},end(value){body=JSON.parse(value);},setHeader(){}};
  await handleApi({method,headers},res,new URL(path,'http://localhost'));
  return {status,body};
}
test('integration reports disconnected without authorization',async()=>{const {body}=await call('/api/session');assert.equal(body.jira,false);assert.equal(body.confluence,false);});
test('invalid Google OAuth callbacks return a visible retry URL and clear the temporary cookie',async()=>{
  let status,headers;
  const res={writeHead(code,value){status=code;headers=value;},end(){}};
  await handleApi({method:'GET',headers:{}},res,new URL('http://127.0.0.1:5175/api/google/callback?state=invalid&error=access_denied'));
  assert.equal(status,303);
  assert.match(headers.Location,/#\/meetings\?googleError=/);
  assert.match(headers['Set-Cookie'],/Max-Age=0/);
});
test('protected workspace, Calendar, notification, Confluence and Jira endpoints require an authenticated session',async()=>{for(const path of ['/api/workspace','/api/workspace/revision','/api/spaces','/api/pages?spaceId=1','/api/jira/matches?id=a','/api/google/calendar/events?timeMin=2026-01-01T00:00:00Z&timeMax=2026-01-02T00:00:00Z','/api/notifications/settings'])assert.equal((await call(path)).status,401);assert.equal((await call('/api/jira/sync','POST')).status,401);assert.equal((await call('/api/notifications/test','POST')).status,401);});
test('local transcription uploads require the ChronoSync origin and supported audio type',async()=>{
  assert.equal((await call('/api/transcriptions','POST',{'content-type':'audio/webm'})).status,403);
  assert.equal((await call('/api/transcriptions','POST',{origin:'https://example.invalid','content-type':'audio/webm'})).status,403);
  assert.equal((await call('/api/transcriptions','POST',{origin:'http://127.0.0.1:5175','content-type':'application/json'})).status,415);
});
test('Confluence ADF conversion preserves source lines',()=>{assert.equal(textFromAdf({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Decision: Approved'}]},{type:'paragraph',content:[{type:'text',text:'Action: Review'}]}]}),'Decision: Approved\nAction: Review\n');});
test('shared task updates are private to the assignee and originator and confirmations remain owner-controlled',()=>{
  const task={commitmentId:'meeting:1',originEmployeeId:'recorder',assigneeId:'assignee',assigneeName:'Hazel',title:'Review API',description:'Assignee: please review the API',status:'open',confirmationStatus:'pending',conflictFlags:[],history:[]};
  const stored=mergeSharedTasks([],[task],'recorder','Deon');
  assert.equal(visibleSharedTasks(stored,'recorder').length,1);
  assert.equal(visibleSharedTasks(stored,'assignee').length,1);
  assert.equal(visibleSharedTasks(stored,'outsider').length,0);
  const confirmed=mergeSharedTasks(stored,[{...task,confirmationStatus:'confirmed'}],'assignee','Hazel');
  assert.equal(confirmed[0].confirmationStatus,'confirmed');
  assert.equal(mergeSharedTasks(confirmed,[task],'recorder','Deon')[0].confirmationStatus,'confirmed');
  assert.throws(()=>mergeSharedTasks(stored,[{...task,confirmationStatus:'confirmed'}],'recorder','Deon'),/assigned employee/);
});
test('unresolved tasks reach only the employee named in the commitment and cannot be claimed by others',()=>{
  const task={commitmentId:'meeting:2',originEmployeeId:'recorder',assigneeId:null,assigneeName:'Hazel',title:'Review API',description:'Hazel, please review the API.',status:'open',confirmationStatus:'clarification',conflictFlags:['ambiguous ownership'],history:[]};
  const stored=mergeSharedTasks([],[task],'recorder','Deon');
  assert.equal(visibleSharedTasks(stored,'hazel-account','Hazel').length,1);
  assert.equal(visibleSharedTasks(stored,'other-account','Rahul').length,0);
  assert.equal(visibleSharedTasks(stored,'hazel-account','Hazel',[{accountId:'hazel-account',name:'Hazel'},{accountId:'other-hazel',name:'Hazel'}]).length,0);
  const claimed=mergeSharedTasks(stored,[{...task,assigneeId:'hazel-account',confirmationStatus:'confirmed',conflictFlags:[]}],'hazel-account','Hazel');
  assert.equal(claimed[0].assigneeId,'hazel-account');
  assert.equal(claimed[0].confirmationStatus,'confirmed');
  assert.throws(()=>mergeSharedTasks(stored,[{...task,assigneeId:'other-account',confirmationStatus:'confirmed'}],'other-account','Rahul'),/named employee/);
});
