import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';

const dataDirectory=await mkdtemp(resolve(tmpdir(),'chronosync-calendar-'));
process.env.CHRONOSYNC_DATA_DIR=dataDirectory;
process.env.GOOGLE_CLIENT_ID='calendar-test-client';
process.env.GOOGLE_CLIENT_SECRET='calendar-test-secret';
process.env.GOOGLE_REDIRECT_URI='http://127.0.0.1:5175/api/google/callback';
const {connectGoogle,connectGoogleCalendar,googleCallback,googleCalendarAuthorized,getGoogleSession}=await import('../google-meet.js');
const {handleApi,saveWorkspace}=await import('../backend.js');
const externalEvent={id:'external-meeting',summary:'Existing Google meeting',start:{dateTime:'2026-12-23T12:00:00Z',timeZone:'UTC'},end:{dateTime:'2026-12-23T12:30:00Z',timeZone:'UTC'},hangoutLink:'https://meet.google.com/abc-defg-hij'};
const calendarEvents=new Map();
let creates=0,updates=0;
let meetRefreshes=0,calendarRefreshes=0;
const originalFetch=globalThis.fetch;

function jsonResponse(value,status=200){return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});}
function response(){return {writeHead(status,headers){this.status=status;this.headers=headers;},end(value){this.body=value;},setHeader(){}};}
async function call(cookie,path,method='GET',bodyValue){
  let status,body;
  const request={method,headers:{cookie,origin:'http://127.0.0.1:5175'},async *[Symbol.asyncIterator](){if(bodyValue!==undefined)yield Buffer.from(JSON.stringify(bodyValue));}};
  const result={writeHead(code){status=code;},end(value){body=JSON.parse(value);},setHeader(){}};
  await handleApi(request,result,new URL(path,'http://127.0.0.1:5175'));
  return {status,body};
}

test('incremental Calendar OAuth, owned-event sync, updates, duplicate prevention, and isolation',async t=>{
  t.after(async()=>{globalThis.fetch=originalFetch;await rm(dataDirectory,{recursive:true,force:true});});
  globalThis.fetch=async(input,init={})=>{
    const url=new URL(input),method=init.method||'GET';
    if(url.hostname==='oauth2.googleapis.com'){
      const form=new URLSearchParams(init.body);
      if(form.get('grant_type')==='authorization_code'){
        const calendar=form.get('code')==='calendar-code';
        return jsonResponse({access_token:calendar?'calendar-token':'meet-token',refresh_token:calendar?'calendar-refresh':'meet-refresh',expires_in:3600,scope:calendar?'https://www.googleapis.com/auth/calendar.events.owned':'openid profile https://www.googleapis.com/auth/meetings.space.readonly'});
      }
      if(form.get('refresh_token')==='calendar-refresh')calendarRefreshes++;
      if(form.get('refresh_token')==='meet-refresh')meetRefreshes++;
      return jsonResponse({access_token:'refreshed-token',expires_in:3600});
    }
    if(url.hostname==='openidconnect.googleapis.com')return jsonResponse({sub:'calendar-test-user',name:'Calendar Employee'});
    if(url.hostname==='meet.googleapis.com')return jsonResponse({conferenceRecords:[]});
    if(url.hostname==='www.googleapis.com'&&url.pathname.endsWith('/calendar/v3/calendars/primary/events')){
      if(method==='GET'){
        const search=url.searchParams.get('privateExtendedProperty');
        const items=search?[...calendarEvents.values()].filter(item=>item.extendedProperties?.private?.chronosyncCommitmentId===search.split('=')[1]):[externalEvent,...calendarEvents.values()];
        return jsonResponse({items});
      }
      if(method==='POST'){
        creates++;
        const event={...JSON.parse(init.body),id:`chronosync-${creates}`};
        calendarEvents.set(event.id,event);return jsonResponse(event);
      }
    }
    const eventMatch=/\/calendar\/v3\/calendars\/primary\/events\/([^/]+)$/.exec(url.pathname);
    if(url.hostname==='www.googleapis.com'&&eventMatch){
      const id=decodeURIComponent(eventMatch[1]),event=calendarEvents.get(id);
      if(!event)return jsonResponse({error:'not found'},404);
      if(method==='PATCH'){
        updates++;const updated={...event,...JSON.parse(init.body)};calendarEvents.set(id,updated);return jsonResponse(updated);
      }
      return jsonResponse(event);
    }
    throw new Error(`Unexpected test request: ${method} ${url}`);
  };

  const meetStart=response();
  await connectGoogle({headers:{host:'127.0.0.1:5175'}},meetStart);
  const meetAuthorization=new URL(meetStart.headers.Location);
  assert.equal(meetAuthorization.searchParams.get('redirect_uri'),'http://127.0.0.1:5175/api/google/callback');
  assert.match(meetAuthorization.searchParams.get('scope'),/meetings\.space\.readonly/);
  const oauthCookie=meetStart.headers['Set-Cookie'].split(';')[0];
  const meetState=new URL(meetStart.headers.Location).searchParams.get('state');
  const meetCallback=response();
  await googleCallback({headers:{cookie:oauthCookie}},meetCallback,new URL(`http://127.0.0.1:5175/api/google/callback?state=${meetState}&code=meet-code`));
  const meetCookie=meetCallback.headers['Set-Cookie'][0].split(';')[0];
  const google=getGoogleSession({headers:{cookie:meetCookie}});
  google.expires=Date.now()-1;
  assert.equal((await call(meetCookie,'/api/google/conferences?link=abc-defg-hij')).status,200);
  assert.equal(meetRefreshes,1);
  const calendarStart=response();
  await connectGoogleCalendar({headers:{host:'127.0.0.1:5175',cookie:meetCookie}},calendarStart,google);
  const calendarAuthorization=new URL(calendarStart.headers.Location);
  assert.equal(calendarAuthorization.searchParams.get('redirect_uri'),'http://127.0.0.1:5175/api/google/callback');
  assert.equal(calendarAuthorization.searchParams.get('scope'),'https://www.googleapis.com/auth/calendar.events.owned');
  assert.equal(calendarAuthorization.searchParams.get('include_granted_scopes'),'true');
  const calendarState=new URL(calendarStart.headers.Location).searchParams.get('state');
  const calendarCallback=response();
  await googleCallback({headers:{cookie:calendarStart.headers['Set-Cookie'].split(';')[0]}},calendarCallback,new URL(`http://127.0.0.1:5175/api/google/callback?state=${calendarState}&code=calendar-code`));
  assert.equal(calendarCallback.headers.Location,'/#/calendar');
  assert.equal(googleCalendarAuthorized(google,{employee:{accountId:'google:someone-else'},site:{id:'google-meet'}}),false);
  const connectedStatus=await call(meetCookie,'/api/session');
  assert.equal(connectedStatus.body.google,true);
  assert.equal(connectedStatus.body.googleCalendar,true);

  const reconnect=response();
  await connectGoogle({headers:{host:'127.0.0.1:5175',cookie:meetCookie}},reconnect);
  const reconnectState=new URL(reconnect.headers.Location).searchParams.get('state');
  const reconnectCookie=reconnect.headers['Set-Cookie'].split(';')[0];
  const reconnected=response();
  await googleCallback({headers:{cookie:reconnectCookie}},reconnected,new URL(`http://127.0.0.1:5175/api/google/callback?state=${reconnectState}&code=meet-reconnect`));
  const reconnectedGoogle=getGoogleSession({headers:{cookie:reconnected.headers['Set-Cookie'][0].split(';')[0]}});
  assert.equal(googleCalendarAuthorized(reconnectedGoogle,reconnectedGoogle),true);

  const session=getGoogleSession({headers:{cookie:meetCookie}});
  const task={commitmentId:'meeting:calendar-test',originEmployeeId:session.employee.accountId,assigneeId:session.employee.accountId,assigneeName:session.employee.name,projectId:'personal-meetings',title:'Review launch checklist',description:'Review the launch checklist.',dueDate:'2026-12-24',priority:'high',status:'open',confirmationStatus:'confirmed',conflictFlags:[],history:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
  await saveWorkspace(session,{meetings:[],tasks:[task]});
  assert.equal((await call(meetCookie,'/api/google/calendar/settings','PUT',{syncEnabled:true})).status,200);
  const range=new URLSearchParams({timeMin:'2026-12-01T00:00:00.000Z',timeMax:'2027-01-15T00:00:00.000Z',timeZone:'UTC'});
  reconnectedGoogle.calendar.expires=Date.now()-1;
  const first=await call(meetCookie,`/api/google/calendar/sync`,'POST',Object.fromEntries(range));
  assert.equal(first.status,200);
  assert.equal(calendarRefreshes,1);
  assert.equal(first.body.synced,1);
  assert.equal(first.body.events.length,1);
  assert.equal(first.body.events[0].id,'external-meeting');
  assert.equal(first.body.events[0].title,'Existing Google meeting');
  assert.equal(creates,1);
  await call(meetCookie,'/api/google/calendar/sync','POST',Object.fromEntries(range));
  assert.equal(creates,1);
  assert.equal(updates,0);

  const revised={...task,dueDate:'2026-12-29',updatedAt:new Date().toISOString()};
  assert.equal((await call(meetCookie,'/api/workspace','PUT',{meetings:[],tasks:[revised]})).status,200);
  assert.equal(updates,1);
  assert.equal(calendarEvents.get('chronosync-1').start.date,'2026-12-29');
  assert.equal((await call('chronosync_google=not-a-session','/api/google/calendar/events?'+range)).status,401);
});
