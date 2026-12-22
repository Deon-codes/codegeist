import {useEffect,useState} from 'react';
import type {Commitment,Priority} from './index.js';
import {api,type Project, type Workspace} from './data';
import {Card} from './components';

type Preferences={enabled:boolean;assigned:boolean;deadline24h:boolean;deadline2h:boolean;overdue:boolean;revised:boolean;reassigned:boolean;timeZone:string};
type DeviceSettings={pushConfigured:boolean;publicKey:string|null;preferences:Preferences;subscriptionCount:number;deliveries:{commitmentId:string;kind:string;sentAt:string;status:string;responseCode?:number}[]};
type TestPayload={title:string;body:string;tag:string;url:string;demo:boolean};
const defaults:Preferences={enabled:false,assigned:true,deadline24h:true,deadline2h:true,overdue:true,revised:true,reassigned:true,timeZone:'UTC'};

function decodeKey(value:string){
  const padded=value+'='.repeat((4-value.length%4)%4);
  const raw=atob(padded.replace(/-/g,'+').replace(/_/g,'/'));
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return bytes;
}
function demoPayload(tasks:Commitment[],projects:Project[],accountId:string):TestPayload{
  const order:Record<string,number>={critical:0,high:1,medium:2,low:3};
  const task=tasks.filter(item=>item.assigneeId===accountId&&item.status==='open'&&['pending','confirmed'].includes(item.confirmationStatus)).sort((a,b)=>(order[a.priority||'']??4)-(order[b.priority||'']??4)||(a.dueDate||'9999').localeCompare(b.dueDate||'9999'))[0];
  if(!task)return {title:'ChronoSync · Demo notification',body:'Demo notification · no eligible task was found.',tag:'chronosync-test-demo',url:'/#/notifications',demo:true};
  const project=projects.find(item=>item.id===task.projectId)?.name||task.projectId||'Unspecified project';
  return {title:`ChronoSync · Demo: ${task.title}`,body:`${project} · ${task.priority||'Priority unset'} · ${task.dueDate?`Due ${task.dueDate}`:'No deadline'}`,tag:`chronosync-test-${task.commitmentId}`,url:`/#/tasks?task=${encodeURIComponent(task.commitmentId)}`,demo:true};
}

export function NotificationSettings({workspace,compact=false}:{workspace:Workspace;compact?:boolean}){
  const [settings,setSettings]=useState<DeviceSettings|null>(null),[timeZone,setTimeZone]=useState('UTC'),[status,setStatus]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[apiUnavailable,setApiUnavailable]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    api<DeviceSettings>('notifications/settings').then(value=>{if(!cancelled){setSettings(value);setTimeZone(value.preferences.timeZone);}}).catch(reason=>{if(!cancelled){setApiUnavailable(true);setError(reason instanceof Error?reason.message:String(reason));}});
    return ()=>{cancelled=true;};
  },[]);
  async function savePreferences(preferences:Preferences){
    if(apiUnavailable)return;
    setBusy(true);setError('');setStatus('');
    try{const saved=await api<DeviceSettings>('notifications/settings',{method:'PUT',body:JSON.stringify(preferences)});setSettings(saved);setTimeZone(saved.preferences.timeZone);setStatus('Reminder preferences saved.');}
    catch(reason){setTimeZone(settings?.preferences.timeZone||'UTC');setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  async function sendTest(){
    setBusy(true);setError('');setStatus('');
    try{
      if(!window.isSecureContext||!('Notification'in window)||!('serviceWorker'in navigator)){
        setStatus('This browser or connection does not support secure device notifications. No notification was sent.');return;
      }
      let permission=Notification.permission;
      if(permission==='default')permission=await Notification.requestPermission();
      if(permission!=='granted'){setStatus(permission==='denied'?'Notification permission is denied. No notification was sent.':'Notification permission was not granted. No notification was sent.');return;}
      const registration=await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      let payload:TestPayload=workspace.demo?demoPayload(workspace.tasks,workspace.projects,workspace.employee.accountId):await api<TestPayload>('notifications/test',{method:'POST'});
      let pushNote='';
      if(settings?.pushConfigured&&settings.publicKey&&'PushManager'in window){
        try{
          let subscription=await registration.pushManager.getSubscription();
          if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(settings.publicKey)});
          const saved=await api<DeviceSettings>('notifications/subscription',{method:'PUT',body:JSON.stringify({subscription:subscription.toJSON()})});
          setSettings(saved);
          pushNote=saved.preferences.enabled?' Web Push is enabled for scheduled reminders.':' Device registered; enable scheduled reminders below to receive automatic alerts.';
        }catch(reason){pushNote=` Scheduled push setup failed: ${reason instanceof Error?reason.message:String(reason)}`;}
      }else if(!settings?.pushConfigured)pushNote=' Scheduled reminders require server VAPID configuration.';
      await registration.showNotification(payload.title,{body:payload.body,tag:payload.tag,data:{url:payload.url},requireInteraction:false});
      setStatus(`${payload.demo?'Demo notification':'Task notification'} shown by the browser for this device.${pushNote}`);
    }catch(reason){setError(`Notification was not delivered: ${reason instanceof Error?reason.message:String(reason)}`);}
    finally{setBusy(false);}
  }
  async function update<Key extends keyof Preferences>(key:Key,value:Preferences[Key]){
    if(!settings)return;
    const preferences={...settings.preferences,[key]:value};
    await savePreferences(preferences);
  }
  async function disableDevice(){
    setBusy(true);setError('');setStatus('');
    try{
      const registration=await navigator.serviceWorker.getRegistration('/');
      const subscription=await registration?.pushManager.getSubscription();
      if(subscription){await api<DeviceSettings>('notifications/subscription',{method:'DELETE',body:JSON.stringify({endpoint:subscription.endpoint})});await subscription.unsubscribe();}
      setSettings(await api<DeviceSettings>('notifications/settings'));
      setStatus('This device is unsubscribed from scheduled Web Push reminders.');
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  const preferences=settings?.preferences||defaults;
  return <Card title={compact?'Device notifications':'Device notification settings'} className="notification-settings">
    <div className="notification-test-row"><div><strong>Send a Test Notification</strong><small>Delivers a real browser/OS notification to this device; it is not an in-app toast.</small></div><button className="primary" disabled={busy} onClick={()=>void sendTest()}>{busy?'Working…':'Send Test Notification'}</button></div>
    <p className="notice">Scheduled reminders: {settings?(preferences.enabled?'On':'Off'):'unavailable'} · Permission: {typeof Notification==='undefined'?'unsupported':Notification.permission}. Background Web Push: {settings?.pushConfigured?'VAPID configured':'not configured'} · {settings?.subscriptionCount??0} device(s) registered. Background reminders require HTTPS or localhost and a running ChronoSync server.{settings&&!preferences.enabled?' Turn on “Enable scheduled device reminders” below to receive automatic alerts.':''}</p>
    {!compact&&settings&&<div className="review-form notification-preferences">
      {([
        ['enabled','Enable scheduled device reminders'],
        ['assigned','High-priority tasks assigned or confirmed'],
        ['deadline24h','Deadline within 24 hours'],
        ['deadline2h','Deadline within 2 hours'],
        ['overdue','Overdue tasks'],
        ['revised','Deadline revised'],
        ['reassigned','Task reassigned to me']
      ] as [keyof Preferences,string][]).map(([key,label])=><label className="toggle" key={key}><input type="checkbox" checked={Boolean(preferences[key])} disabled={busy||apiUnavailable} onChange={event=>void update(key,event.target.checked)}/>{label}</label>)}
      <label>Reminder time zone<input value={timeZone} disabled={busy||apiUnavailable} onChange={event=>setTimeZone(event.target.value)} onBlur={()=>void savePreferences({...preferences,timeZone})}/></label>
      <button disabled={busy||apiUnavailable||!settings.subscriptionCount} onClick={()=>void disableDevice()}>Disable this device</button>
      {settings.deliveries.length>0&&<div className="history"><strong>Recent device delivery attempts</strong>{settings.deliveries.map((item,index)=><p key={`${item.commitmentId}:${item.kind}:${index}`}>{item.kind} · {item.status} · {new Date(item.sentAt).toLocaleString()}</p>)}</div>}
    </div>}
    {status&&<p role="status">{status}</p>}
    {error&&<p role="alert" className="error">{error}</p>}
  </Card>;
}
