import {createHash,randomUUID} from 'node:crypto';
import {appUrl} from './origins.js';
import {extract,reconcile} from './src/index.js';

const clientId=process.env.GOOGLE_CLIENT_ID;
const clientSecret=process.env.GOOGLE_CLIENT_SECRET;
const redirectUri=process.env.GOOGLE_REDIRECT_URI||'http://127.0.0.1:5175/api/google/callback';
const scope='https://www.googleapis.com/auth/meetings.space.readonly';
const calendarScope='https://www.googleapis.com/auth/calendar.events.owned';
const sessions=new Map();
const authorizations=new Map();
const watches=new Map();
const configured=Boolean(clientId&&clientSecret);
const secureCookie=redirectUri.startsWith('https://')?'; Secure':'';
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const hash=value=>createHash('sha256').update(value).digest('hex');
const clearOAuthCookie=`chronosync_google_oauth=; Path=/api/google; HttpOnly; SameSite=Lax${secureCookie}; Max-Age=0`;
const cookie=id=>`chronosync_google=${id}; Path=/; HttpOnly; SameSite=Lax${secureCookie}; Max-Age=28800`;
const sessionId=req=>/\bchronosync_google=([a-f0-9-]+)/.exec(req.headers.cookie||'')?.[1];
const oauthCookie=id=>`chronosync_google_oauth=${id}; Path=/api/google; HttpOnly; SameSite=Lax${secureCookie}; Max-Age=1800`;
const oauthId=req=>/\bchronosync_google_oauth=([a-f0-9-]+)/.exec(req.headers.cookie||'')?.[1];
const employeeSessionId=req=>/\bchronosync_session=([a-f0-9-]+)/.exec(req.headers.cookie||'')?.[1];

export function meetingCode(value){
  const text=String(value||'').trim().toLowerCase();
  const direct=/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
  if(direct.test(text))return text;
  try{const url=new URL(text);const code=url.pathname.slice(1);if(url.protocol==='https:'&&url.hostname==='meet.google.com'&&direct.test(code))return code;}catch{}
  throw fail('Enter a Google Meet link or meeting code.');
}

async function googleRequest(url,options={}){
  let response;
  try{response=await fetch(url,{...options,signal:AbortSignal.timeout(25000)});}catch{throw fail('Google Meet could not be reached.',502);}
  if(!response.ok)throw fail(response.status===403?'Google Meet access denied. Check meeting and transcript permissions.':`Google returned ${response.status}.`,response.status===401||response.status===403||response.status===429?response.status:502);
  return response.json();
}

async function accessToken(session){
  if(session.expires>Date.now()+60000)return session.token;
  if(!session.refreshToken)throw fail('Google authorization expired. Reconnect Google Meet.',401);
  if(!session.refreshing)session.refreshing=googleRequest('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:session.refreshToken,grant_type:'refresh_token'})}).then(token=>{session.token=token.access_token;session.expires=Date.now()+token.expires_in*1000;return session.token;}).finally(()=>{session.refreshing=null;});
  return session.refreshing;
}
async function meetRequest(session,path,params={}){
  const url=new URL(`https://meet.googleapis.com/v2/${path}`);
  for(const [name,value] of Object.entries(params))if(value)url.searchParams.set(name,value);
  return googleRequest(url,{headers:{Authorization:`Bearer ${await accessToken(session)}`}});
}

export function getGoogleSession(req){const session=sessions.get(sessionId(req));return session&&session.validUntil>Date.now()?session:null;}
export function googleStatus(req){const session=getGoogleSession(req);return {googleConfigured:configured,google:!!session?.meetAuthorized,googleCalendar:!!session?.calendar};}
export function googleAuthorizationFlow(state){return authorizations.get(state)?.flow||'meet';}
async function exchange(code){return googleRequest('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,code,grant_type:'authorization_code'})});}
/** Sign-in asks only who someone is. It gives no access to Meet or Calendar, and keeps no token. */
export async function startGoogleSignIn(req,res){
  if(!configured)throw fail('Google sign-in is not configured.',503);
  const origin=new URL(redirectUri).origin;
  if(req.headers.host!==new URL(origin).host){res.writeHead(302,{Location:`${origin}/api/auth/google`});res.end();return;}
  const id=randomUUID(),state=randomUUID(),now=Date.now();
  for(const [key,record] of authorizations)if(record.expires<=now)authorizations.delete(key);
  authorizations.set(state,{id,flow:'sign-in',expires:now+600000});
  const params=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:'openid email profile',state,prompt:'select_account'});
  res.writeHead(302,{Location:`https://accounts.google.com/o/oauth2/v2/auth?${params}`,'Set-Cookie':oauthCookie(id)});res.end();
}
export async function finishGoogleSignIn(req,url){
  const state=url.searchParams.get('state'),record=authorizations.get(state),code=url.searchParams.get('code');
  if(!record||record.flow!=='sign-in'||record.expires<Date.now()||record.id!==oauthId(req))throw fail('Google sign-in expired. Try again.',403);
  authorizations.delete(state);
  if(!code)throw fail('Google sign-in was cancelled.',403);
  const token=await exchange(code),profile=await googleRequest('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:`Bearer ${token.access_token}`}});
  if(!profile.sub)throw fail('Google account identity could not be verified.',403);
  return profile;
}
export {clearOAuthCookie};
export async function connectGoogle(req,res,identity=null){
  if(!configured)throw fail('Google Meet OAuth is not configured.',503);
  // Start OAuth at the registered callback origin, even when Vite or localhost initiated the request.
  const origin=new URL(redirectUri).origin;
  if(req.headers.host!==new URL(origin).host){res.writeHead(302,{Location:`${origin}/api/google/connect`});res.end();return;}
  const userId=identity?.user.id??null,held=sessions.get(sessionId(req));
  // Another person's connection in this browser is never reused.
  const id=held&&(held.ownerUserId??null)!==userId?randomUUID():sessionId(req)||oauthId(req)||randomUUID(),state=randomUUID();
  const now=Date.now();
  for(const [key,record] of authorizations)if(record.expires<=now)authorizations.delete(key);
  authorizations.set(state,{id,userId,expires:now+1800000});
  const params=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:`openid profile ${scope}`,state,access_type:'offline',prompt:'consent'});
  res.writeHead(302,{Location:`https://accounts.google.com/o/oauth2/v2/auth?${params}`,'Set-Cookie':oauthCookie(id)});res.end();
}
export async function connectGoogleCalendar(req,res,identity){
  if(!configured)throw fail('Google Calendar OAuth is not configured.',503);
  const session=getGoogleSession(req);
  if(!session?.meetAuthorized)throw fail('Connect Google Meet before adding Calendar access.',401);
  const origin=new URL(redirectUri).origin;
  if(req.headers.host!==new URL(origin).host){res.writeHead(302,{Location:`${origin}/api/google/calendar/connect`});res.end();return;}
  const state=randomUUID(),now=Date.now();
  for(const [key,record] of authorizations)if(record.expires<=now)authorizations.delete(key);
  authorizations.set(state,{id:session.id,sub:session.sub,ownerAccountId:identity.employee.accountId,ownerSiteId:identity.site.id,userId:identity.user?.id??null,ownerSessionId:identity.site.id==='google-meet'?session.id:identity.sessionId??employeeSessionId(req),flow:'calendar',expires:now+1800000});
  const params=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:calendarScope,state,access_type:'offline',prompt:'consent',include_granted_scopes:'true'});
  res.writeHead(302,{Location:`https://accounts.google.com/o/oauth2/v2/auth?${params}`,'Set-Cookie':oauthCookie(session.id)});res.end();
}
export async function googleCallback(req,res,url,identity=null,onConnected=async()=>{}){
  const state=url.searchParams.get('state'),record=authorizations.get(state);
  const code=url.searchParams.get('code');
  if(!record||record.expires<Date.now())throw fail('The Google authorization request expired or was already used. Click Connect Google Meet to start again.',403);
  if(record.id!==oauthId(req))throw fail('The Google authorization session cookie is missing. Reconnect from http://127.0.0.1:5175 in the same browser tab.',403);
  if((record.userId??null)!==(identity?.user.id??null))throw fail('You signed in as someone else while connecting Google. Start the connection again.',403);
  authorizations.delete(state);
  if(url.searchParams.get('error')==='access_denied')throw fail('Google access was declined. Click Connect Google Meet and grant the requested permissions.',403);
  if(!code)throw fail('Google did not return an authorization code. Start the connection again.',403);
  if(record.flow==='calendar'){
    const existing=sessions.get(record.id);
    if(!existing||existing.sub!==record.sub||!existing.meetAuthorized)throw fail('The Google Meet session changed. Reconnect and authorize Calendar again.',403);
    if(record.ownerSiteId!=='google-meet'&&(!record.ownerSessionId||record.ownerSessionId!==(identity?.sessionId??employeeSessionId(req))))throw fail('The authenticated employee session changed. Reconnect Google Calendar.',403);
    const token=await exchange(code);
    if(!token.scope?.split(' ').includes(calendarScope))throw fail('Grant the requested Google Calendar event access to continue.',403);
    const profile=await googleRequest('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:`Bearer ${token.access_token}`}});
    if(profile.sub!==existing.sub)throw fail('The Calendar account must match the connected Google Meet account.',403);
    existing.calendar={token:token.access_token,refreshToken:token.refresh_token||existing.calendar?.refreshToken,expires:Date.now()+token.expires_in*1000,refreshing:null};
    existing.calendarOwnerAccountId=record.ownerAccountId;
    existing.calendarOwnerSiteId=record.ownerSiteId;
    sessions.set(record.id,existing);
    res.writeHead(302,{Location:`${appUrl}/#/calendar`,'Set-Cookie':[clearOAuthCookie]});res.end();return;
  }
  const token=await exchange(code);
  if(!token.scope?.split(' ').includes(scope))throw fail('Grant access to Google Meet to continue.',403);
  const profile=await googleRequest('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:`Bearer ${token.access_token}`}});
  if(!profile.sub)throw fail('Google account identity could not be verified.',403);
  const id=record.id,previous=sessions.get(id);
  const sameAccount=previous?.sub===profile.sub;
  const session={...(sameAccount?previous:{}),id,sub:profile.sub,token:token.access_token,refreshToken:token.refresh_token||(sameAccount?previous.refreshToken:undefined),expires:Date.now()+token.expires_in*1000,validUntil:Date.now()+8*3600000,meetAuthorized:true,ownerUserId:record.userId??null,employee:{accountId:`google:${profile.sub}`,name:profile.name||'Google employee'},site:{id:'google-meet'}};
  sessions.set(id,session);await onConnected(session);res.writeHead(302,{Location:`${appUrl}/#/meetings`,'Set-Cookie':[cookie(id),clearOAuthCookie]});res.end();
}
export function googleCalendarAuthorized(session,identity){
  return Boolean(session?.calendar&&session.calendarOwnerAccountId===identity?.employee?.accountId&&session.calendarOwnerSiteId===identity?.site?.id);
}
export async function googleCalendarRequest(session,path,params={},bodyValue,method=bodyValue?'POST':'GET'){
  if(!session?.calendar)throw fail('Connect Google Calendar first.',401);
  const calendar=session.calendar;
  if(calendar.expires<=Date.now()+60000){
    if(!calendar.refreshToken)throw fail('Google Calendar authorization expired. Reconnect Google Calendar.',401);
    if(!calendar.refreshing)calendar.refreshing=googleRequest('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:calendar.refreshToken,grant_type:'refresh_token'})}).then(token=>{calendar.token=token.access_token;calendar.expires=Date.now()+token.expires_in*1000;return calendar.token;}).finally(()=>{calendar.refreshing=null;});
    await calendar.refreshing;
  }
  const url=new URL(`https://www.googleapis.com/calendar/v3/${path}`);
  for(const [name,value] of Object.entries(params))if(value!==undefined&&value!==null)url.searchParams.set(name,String(value));
  const response=await googleRequest(url,{method,headers:{Authorization:`Bearer ${calendar.token}`,'Content-Type':'application/json'},...(bodyValue?{body:JSON.stringify(bodyValue)}:{})});
  return response;
}
export function disconnectGoogleCalendar(session){
  if(!session)return;
  for(const [state,record] of authorizations)if(record.id===session.id&&record.flow==='calendar')authorizations.delete(state);
  delete session.calendar;delete session.calendarOwnerAccountId;delete session.calendarOwnerSiteId;
}
export function disconnectGoogle(req,res){const id=sessionId(req);sessions.delete(id);for(const [state,record] of authorizations)if(record.id===id)authorizations.delete(state);for(const watch of watches.values())if(watch.session.id===id&&!['imported','cancelled'].includes(watch.status))watch.status='cancelled';res.setHeader('Set-Cookie',[`chronosync_google=; Path=/; HttpOnly; SameSite=Lax${secureCookie}; Max-Age=0`,clearOAuthCookie]);}

async function list(session,path,key,params={},request=meetRequest){
  const results=[];let pageToken;
  do{const page=await request(session,path,{...params,pageSize:'100',pageToken});results.push(...(page[key]||[]));pageToken=page.nextPageToken;if(results.length>10000)throw fail('Meeting result limit exceeded.',409);}while(pageToken);
  return results;
}
export async function listConferences(session,code,request=meetRequest){return list(session,'conferenceRecords','conferenceRecords',{filter:`space.meeting_code = "${meetingCode(code)}"`},request);}

const participantName=participant=>participant?.signedinUser?.displayName||participant?.anonymousUser?.displayName||participant?.phoneUser?.displayName||'Unknown participant';
export async function collectTranscript(session,record,code,title,projectId,request=meetRequest,timeZone){
  if(!/^conferenceRecords\/[A-Za-z0-9_-]+$/.test(record.name)||!record.endTime)throw fail('Wait for the conference to end.',409);
  const transcripts=await list(session,`${record.name}/transcripts`,'transcripts',{},request);
  if(!transcripts.length||transcripts.some(t=>t.state!=='FILE_GENERATED'))return null;
  const participants=await list(session,`${record.name}/participants`,'participants',{},request);
  const byId=new Map(participants.map(p=>[p.name,p]));
  const entries=[];
  for(const transcript of transcripts){
    const all=await list(session,`${transcript.name}/entries`,'transcriptEntries',{},request);
    entries.push(...all.filter(e=>typeof e.text==='string'&&e.text.trim()).map(e=>({...e,displayName:participantName(byId.get(e.participant)),googleUser:byId.get(e.participant)?.signedinUser?.user||null})));
  }
  entries.sort((a,b)=>String(a.startTime).localeCompare(String(b.startTime))||a.name.localeCompare(b.name));
  if(!entries.length)return null;
  return {meetingId:`meet-${hash(record.name).slice(0,24)}`,title:title||`Google Meet ${code}`,date:record.startTime,timeZone,projectId,sourceReference:`https://meet.google.com/${code}`,transcript:entries.map(e=>`${e.displayName}: ${e.text.replace(/\s+/g,' ').trim()}`).join('\n'),participants:participants.map(participantName),googleMeet:{conferenceRecord:record.name,endedAt:record.endTime,transcripts:transcripts.map(t=>t.name),people:participants.map(p=>({displayName:participantName(p),googleUser:p.signedinUser?.user||null})),entries}};
}

export function importGoogleMeeting(state,meeting,googleSession,employee,members=[]){
  if(state.meetings.some(item=>item.googleMeet?.conferenceRecord===meeting.googleMeet.conferenceRecord))return state;
  const commitments=[];
  for(const [index,entry] of meeting.googleMeet.entries.entries()){
    const text=entry.text.replace(/\s+/g,' ').trim();
    const normalized=text.replace(/^I(?:’|')ll\s+/i,'I will ');
    const directed=/^([^,]{1,80}),\s*please\s+(?!not\b)(.+)$/i.exec(normalized);
    const recipients=directed?(meeting.googleMeet.people||[]).filter(person=>person.displayName.toLowerCase()===directed[1].trim().toLowerCase()):[];
    const person=directed?(recipients.length===1?recipients[0]:null):/^I\s+(?:will|shall)\s+/i.test(normalized)?entry:null;
    const spoken=directed?`${directed[1]}: I will ${directed[2]}`:`${entry.displayName}: ${normalized}`;
    const explicit=/^(?:Action(?: item)?|Task|Commitment)\s*:/i.test(normalized)?normalized:spoken;
    for(const task of extract({...meeting,transcript:explicit},{members,originEmployeeId:employee.accountId})){
      const isOwn=person?.googleUser===`users/${googleSession.sub}`;
      const owner=isOwn?employee.accountId:task.assigneeId;
      const conflictFlags=owner?task.conflictFlags.filter(f=>f!=='ambiguous ownership'):[...new Set([...task.conflictFlags,'ambiguous ownership'])];
      commitments.push({...task,commitmentId:`${meeting.meetingId}:${index+1}`,description:`${entry.displayName}: ${text}`,assigneeId:owner,confirmationStatus:conflictFlags.length?'clarification':'pending',conflictFlags,history:[{...task.history[0],text:`${entry.displayName}: ${text}`,assigneeId:owner,sourceEntryId:entry.name,startTime:entry.startTime}]});
    }
  }
  const tasks=reconcile(state.tasks,commitments);
  const processed={...meeting,summary:`${commitments.length} explicit commitments extracted from the Google Meet transcript.`,decisions:[],processingStatus:commitments.some(t=>t.conflictFlags.length)?'needs-review':'processed'};
  return {meetings:[...state.meetings,processed],tasks};
}

export async function startWatch(session,target,options,save,request=meetRequest){
  const code=meetingCode(options.link);
  if(options.authorized!==true)throw fail('Confirm authorization to access the transcript.',403);
  if(typeof options.title!=='string'||options.title.length>180||(options.projectId!==null&&typeof options.projectId!=='string'))throw fail('Enter a valid meeting title and project.');
  if(options.timeZone!==undefined){if(typeof options.timeZone!=='string')throw fail('Enter a valid meeting time zone.');try{new Intl.DateTimeFormat('en-US',{timeZone:options.timeZone}).format(new Date());}catch{throw fail('Enter a valid meeting time zone.');}}
  const records=await listConferences(session,code,request);
  const record=options.recordId?records.find(r=>r.name===options.recordId):records.find(r=>!r.endTime);
  if(options.recordId&&!record)throw fail('The selected conference is unavailable.',404);
  if([...watches.values()].filter(w=>w.session.id===session.id&&!['imported','cancelled','expired','error'].includes(w.status)).length>=10)throw fail('Stop a watch before adding another.',409);
  const watch={id:randomUUID(),session,target,code,title:options.title,projectId:options.projectId,recordId:record?.name||null,timeZone:options.timeZone,createdAt:new Date().toISOString(),status:record?.endTime?'waiting-transcript':record?'in-meeting':'waiting-meeting',save,request,running:false};
  watches.set(watch.id,watch);await advanceWatch(watch);return publicWatch(watch);
}
const publicWatch=watch=>({id:watch.id,code:watch.code,title:watch.title,status:watch.status,employeeId:watch.target.employee.accountId,meetingId:watch.meetingId,message:watch.message});
export function listWatches(session){return [...watches.values()].filter(w=>w.session.id===session.id).map(publicWatch);}
export function stopWatch(session,id){const watch=watches.get(id);if(!watch||watch.session.id!==session.id)throw fail('Meeting watch not found.',404);watch.status='cancelled';}
async function advanceWatch(watch){
  if(watch.running||['imported','cancelled','expired','error'].includes(watch.status))return;
  if(watch.session.validUntil<Date.now()||Date.parse(watch.createdAt)+8*3600000<Date.now()){watch.status='expired';return;}
  watch.running=true;
  try{
    const records=await listConferences(watch.session,watch.code,watch.request);
    if(watch.status==='cancelled')return;
    const record=watch.recordId?records.find(r=>r.name===watch.recordId):records.find(r=>!r.endTime||Date.parse(r.startTime)>=Date.parse(watch.createdAt)-60000);
    if(!record){watch.status='waiting-meeting';return;}
    watch.recordId=record.name;
    if(!record.endTime){watch.status='in-meeting';return;}
    watch.status='waiting-transcript';
    const meeting=await collectTranscript(watch.session,record,watch.code,watch.title,watch.projectId,watch.request,watch.timeZone);
    if(watch.status==='cancelled'||!meeting)return;
    await watch.save(watch.target,meeting,watch.session);
    watch.meetingId=meeting.meetingId;watch.status='imported';watch.message=undefined;
  }catch(error){watch.message=error.message;if(error.status===401||error.status===403)watch.status='error';}
  finally{watch.running=false;}
}
const timer=setInterval(()=>{for(const watch of watches.values())void advanceWatch(watch);},60000);timer.unref();
