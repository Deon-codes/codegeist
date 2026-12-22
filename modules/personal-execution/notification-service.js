import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readdir,readFile,rename,writeFile,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import * as webPush from 'web-push';

const publicKey=process.env.VAPID_PUBLIC_KEY||'';
const privateKey=process.env.VAPID_PRIVATE_KEY||'';
const subject=process.env.VAPID_SUBJECT||'';
const vapidConfigured=Boolean(publicKey&&privateKey&&/^(?:mailto:|https:\/\/)/i.test(subject));
const digest=value=>createHash('sha256').update(value).digest('hex');
const directoryPath=(directory,session)=>resolve(directory,'notifications',`${digest(`${session.site.id}:${session.employee.accountId}`)}.json`);
const defaultPreferences={enabled:false,assigned:true,deadline24h:true,deadline2h:true,overdue:true,revised:true,reassigned:true,timeZone:'UTC'};
const urlFor=id=>`/#/tasks?task=${encodeURIComponent(id)}`;

function validDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(`${value}T00:00:00Z`))&&new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value;}
function localDueAt(date,timeZone){
  if(!validDate(date))return null;
  let value=Date.parse(`${date}T09:00:00Z`);
  try{
    const target=Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7))-1,Number(date.slice(8,10)),9);
    const formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    for(let i=0;i<3;i++){
      const parts=Object.fromEntries(formatter.formatToParts(new Date(value)).map(part=>[part.type,part.value]));
      const shown=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));
      value+=target-shown;
    }
    return value;
  }catch{return null;}
}
function dueTitle(task){return task.title||'Untitled task';}
function currentFor(task,accountId){return task.assigneeId===accountId&&task.status!=='completed'&&task.confirmationStatus!=='rejected';}
function event(task,kind,revision,detail){
  return {key:`${task.commitmentId}:${kind}:${revision}`,kind,commitmentId:task.commitmentId,title:`ChronoSync · ${dueTitle(task)}`,body:detail,url:urlFor(task.commitmentId),tag:`chronosync-${digest(`${task.commitmentId}:${kind}`).slice(0,20)}`};
}

export function reminderCandidates(tasks,{accountId,preferences=defaultPreferences,now=Date.now(),subscribedAt='1970-01-01T00:00:00.000Z'}){
  if(!preferences.enabled)return [];
  const reminders=[];
  for(const task of tasks.filter(item=>currentFor(item,accountId))){
    const updated=Date.parse(task.updatedAt||task.createdAt||'');
    const fresh=Number.isFinite(updated)&&updated>=Date.parse(subscribedAt);
    if(preferences.assigned&&['high','critical'].includes(task.priority)&&fresh&&['pending','confirmed'].includes(task.confirmationStatus)){
      reminders.push(event(task,'high-priority',`${task.assigneeId}:${task.priority}`,`${task.priority.toUpperCase()} priority task assigned or confirmed.`));
    }
    const deadline=task.dueDate&&localDueAt(task.dueDate,preferences.timeZone);
    if(deadline){
      const remaining=deadline-now;
      if(preferences.deadline24h&&remaining<=86400000&&remaining>7200000)reminders.push(event(task,'deadline-24h',task.dueDate,`Deadline approaching within 24 hours · due ${task.dueDate}.`));
      if(preferences.deadline2h&&remaining<=7200000&&remaining>0)reminders.push(event(task,'deadline-2h',task.dueDate,`Deadline approaching within 2 hours · due ${task.dueDate}.`));
      if(preferences.overdue&&remaining<0)reminders.push(event(task,'overdue',task.dueDate,`Overdue · deadline was ${task.dueDate}.`));
    }
    const revisions=[...(task.history||[])].reverse();
    const changed=revisions.find(entry=>entry.instructionType==='deadline-revision'&&entry.assigneeId===accountId&&Date.parse(entry.date||'')>=Date.parse(subscribedAt));
    if(preferences.revised&&changed)reminders.push(event(task,'deadline-revised',`${task.dueDate||'unscheduled'}:${changed.meetingId}:${changed.text}`,`Deadline revised · now ${task.dueDate||'unscheduled'}.`));
    const reassignment=revisions.find(entry=>entry.instructionType==='delegation'&&entry.assigneeId===accountId&&Date.parse(entry.date||'')>=Date.parse(subscribedAt));
    if(preferences.reassigned&&reassignment)reminders.push(event(task,'reassigned',`${reassignment.meetingId}:${reassignment.text}:${accountId}`,`Task reassigned to you.`));
  }
  return reminders;
}

function validSubscription(value){
  if(!value||typeof value.endpoint!=='string'||value.endpoint.length>4096||!value.keys||typeof value.keys.auth!=='string'||typeof value.keys.p256dh!=='string')return false;
  try{
    const endpoint=new URL(value.endpoint);
    return endpoint.protocol==='https:'&&(
      endpoint.hostname==='fcm.googleapis.com'||
      endpoint.hostname.endsWith('.push.services.mozilla.com')||
      endpoint.hostname==='push.services.mozilla.com'||
      endpoint.hostname==='web.push.apple.com'||
      endpoint.hostname.endsWith('.notify.windows.com')
    );
  }catch{return false;}
}
async function readRecord(directory,session){
  try{
    const record=JSON.parse(await readFile(directoryPath(directory,session),'utf8'));
    return {...record,preferences:{...defaultPreferences,...record.preferences},subscriptions:Array.isArray(record.subscriptions)?record.subscriptions:[],deliveries:Array.isArray(record.deliveries)?record.deliveries:[]};
  }catch(error){if(error.code==='ENOENT')return {siteId:session.site.id,accountId:session.employee.accountId,preferences:{...defaultPreferences},subscriptions:[],deliveries:[]};throw error;}
}
async function writeRecord(directory,record){
  const folder=resolve(directory,'notifications');
  await mkdir(folder,{recursive:true,mode:0o700});
  const path=resolve(folder,`${digest(`${record.siteId}:${record.accountId}`)}.json`);
  const temporary=`${path}.${randomUUID()}.tmp`;
  await writeFile(temporary,JSON.stringify(record),{mode:0o600});
  await rename(temporary,path);
}
export async function notificationSettings(directory,session){
  const record=await readRecord(directory,session);
  return {pushConfigured:vapidConfigured,publicKey:vapidConfigured?publicKey:null,preferences:record.preferences,subscriptionCount:record.subscriptions.length,deliveries:record.deliveries.slice(-20).reverse().map(({commitmentId,kind,sentAt,status,responseCode})=>({commitmentId,kind,sentAt,status,responseCode}))};
}
export async function saveNotificationPreferences(directory,session,preferences){
  if(!preferences||typeof preferences!=='object'||typeof preferences.enabled!=='boolean'||typeof preferences.timeZone!=='string')throw Object.assign(new Error('Invalid notification preferences.'),{status:400});
  try{new Intl.DateTimeFormat('en-US',{timeZone:preferences.timeZone});}catch{throw Object.assign(new Error('Select a valid notification time zone.'),{status:400});}
  const updated={...defaultPreferences,...Object.fromEntries(Object.keys(defaultPreferences).filter(key=>key!=='timeZone').map(key=>[key,preferences[key]===undefined?defaultPreferences[key]:preferences[key]])),timeZone:preferences.timeZone};
  if(Object.keys(defaultPreferences).filter(key=>key!=='timeZone').some(key=>typeof updated[key]!=='boolean'))throw Object.assign(new Error('Notification options must be enabled or disabled.'),{status:400});
  const record=await readRecord(directory,session);record.preferences=updated;await writeRecord(directory,record);return notificationSettings(directory,session);
}
export async function savePushSubscription(directory,session,subscription){
  if(!vapidConfigured)throw Object.assign(new Error('Server Web Push is not configured. A local test notification is still available.'),{status:503});
  if(!validSubscription(subscription))throw Object.assign(new Error('Unsupported or invalid browser push subscription.'),{status:400});
  try{webPush.setVapidDetails(subject,publicKey,privateKey);}catch{throw Object.assign(new Error('VAPID configuration is invalid.'),{status:503});}
  const record=await readRecord(directory,session),deviceId=digest(subscription.endpoint);
  if(!record.subscriptions.some(item=>item.deviceId===deviceId)&&record.subscriptions.length>=10)throw Object.assign(new Error('This account already has ten registered devices.'),{status:409});
  const previous=record.subscriptions.find(item=>item.deviceId===deviceId);
  record.subscriptions=[...record.subscriptions.filter(item=>item.deviceId!==deviceId),{deviceId,subscription,createdAt:previous?.createdAt||new Date().toISOString()}];
  await writeRecord(directory,record);return notificationSettings(directory,session);
}
export async function removePushSubscription(directory,session,endpoint){
  if(typeof endpoint!=='string'||endpoint.length>4096)throw Object.assign(new Error('Invalid push subscription endpoint.'),{status:400});
  const record=await readRecord(directory,session);record.subscriptions=record.subscriptions.filter(item=>item.subscription?.endpoint!==endpoint);await writeRecord(directory,record);return notificationSettings(directory,session);
}
function filesFor(directory,record){
  const user=digest(`${record.siteId}:${record.accountId}`),shared=digest(`shared:${record.siteId}`);
  return [resolve(directory,`${user}.json`),resolve(directory,`${shared}.shared.json`)];
}
async function tasksFor(directory,record){
  const tasks=new Map();
  for(const path of filesFor(directory,record)){
    try{const state=JSON.parse(await readFile(path,'utf8'));for(const task of state.tasks||[])if(task?.commitmentId)tasks.set(task.commitmentId,task);}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  return [...tasks.values()];
}
export async function runNotificationScheduler(directory,{now=Date.now(),send=webPush.sendNotification}={}){
  if(!vapidConfigured)return {sent:0,skipped:'VAPID is not configured'};
  webPush.setVapidDetails(subject,publicKey,privateKey);
  const folder=resolve(directory,'notifications');let names;
  try{names=await readdir(folder);}catch(error){if(error.code==='ENOENT')return {sent:0};throw error;}
  let sent=0;
  for(const name of names.filter(value=>/^[a-f0-9]{64}\.json$/.test(value))){
    const path=resolve(folder,name);let record;
    try{record=JSON.parse(await readFile(path,'utf8'));}catch(error){console.error('ChronoSync notification state could not be read:',error.code||'invalid-json');continue;}
    record.preferences={...defaultPreferences,...record.preferences};
    if(!record.preferences.enabled||!record.subscriptions?.length)continue;
    let tasks;
    try{tasks=await tasksFor(directory,record);}catch(error){console.error('ChronoSync reminder tasks could not be read:',error.code||'read-error');continue;}
    for(const device of record.subscriptions){
      const candidates=reminderCandidates(tasks,{accountId:record.accountId,preferences:record.preferences,now,subscribedAt:device.createdAt});
      for(const notification of candidates){
        const already=record.deliveries?.find(item=>item.deviceId===device.deviceId&&item.key===notification.key);
        if(already&&['sending','sent','unknown'].includes(already.status))continue;
        if(already?.status==='failed'&&now-Date.parse(already.sentAt)<900000)continue;
        const delivery={deviceId:device.deviceId,commitmentId:notification.commitmentId,kind:notification.kind,key:notification.key,sentAt:new Date(now).toISOString(),status:'sending'};
        record.deliveries=[...(record.deliveries||[]).filter(item=>!(item.deviceId===device.deviceId&&item.key===notification.key)),delivery].slice(-2000);
        await writeRecord(directory,record);
        try{
          const result=await send(device.subscription,JSON.stringify(notification),{TTL:3600,urgency:'high',topic:digest(notification.key).slice(0,32),timeout:10000});
          delivery.status='sent';delivery.responseCode=result?.statusCode||201;sent++;
        }catch(error){
          const responseCode=Number(error.statusCode)||null;
          delivery.status=responseCode===404||responseCode===410?'expired':responseCode===429||responseCode>=500?'failed':'unknown';
          delivery.responseCode=responseCode;
          if(delivery.status==='expired')record.subscriptions=record.subscriptions.filter(item=>item.deviceId!==device.deviceId);
          console.error('ChronoSync push delivery failed:',responseCode||'network-error');
        }
        await writeRecord(directory,record);
      }
    }
  }
  return {sent};
}
export function startNotificationScheduler(directory){
  let running=false;
  const tick=async()=>{if(running)return;running=true;try{await runNotificationScheduler(directory);}catch(error){console.error('ChronoSync reminder scheduler failed:',error.code||error.status||'scheduler-error');}finally{running=false;}};
  const timer=setInterval(()=>void tick(),60000);timer.unref();void tick();return timer;
}
