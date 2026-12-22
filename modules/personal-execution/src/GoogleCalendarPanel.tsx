import {useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {api,type Connection,type GoogleCalendarEvent,type Project} from './data';
import type {Commitment,Meeting} from './index.js';
import {Badge,Calendar,Card} from './components';

type CalendarSettings={syncEnabled:boolean;lastSyncedAt:string|null};
type CalendarResponse={events:GoogleCalendarEvent[];lastSyncedAt:string|null;synced?:number};
function rangeFor(date:string){
  const [year,month]=date.slice(0,7).split('-').map(Number);
  return {timeMin:new Date(Date.UTC(year,month-1,-6)).toISOString(),timeMax:new Date(Date.UTC(year,month-1,50)).toISOString(),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone};
}

export function GoogleCalendarPanel({today,connection,date,onDate,projects,tasks,meetings,onTask,onMeeting,monthly=false}:{today?:string;connection:Connection;date:string;onDate:(value:string)=>void;projects:Project[];tasks:Commitment[];meetings:Meeting[];onTask:(task:Commitment)=>void;onMeeting:(meeting:Meeting)=>void;monthly?:boolean}){
  const [params]=useSearchParams();
  const [events,setEvents]=useState<GoogleCalendarEvent[]>([]),[settings,setSettings]=useState<CalendarSettings>({syncEnabled:false,lastSyncedAt:null}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const range=rangeFor(date);
  useEffect(()=>{
    if(!connection.googleCalendar){setEvents([]);return;}
    let cancelled=false;
    async function load(){
      setError('');
      try{
        const [saved,result]=await Promise.all([
          api<CalendarSettings>('google/calendar/settings'),
          api<CalendarResponse>(`google/calendar/events?${new URLSearchParams(range)}`)
        ]);
        if(!cancelled){setSettings(saved);setEvents(result.events);setSettings({...saved,lastSyncedAt:result.lastSyncedAt||saved.lastSyncedAt});}
      }catch(reason){if(!cancelled)setError(reason instanceof Error?reason.message:String(reason));}
    }
    void load();
    return ()=>{cancelled=true;};
  },[connection.googleCalendar,date]);
  async function toggleSync(syncEnabled:boolean){
    setBusy(true);setError('');setNotice('');
    try{setSettings(await api<CalendarSettings>('google/calendar/settings',{method:'PUT',body:JSON.stringify({syncEnabled})}));setNotice(syncEnabled?'Confirmed task deadlines will sync when they change.':'Automatic task deadline synchronization is off.');}
    catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  async function syncNow(){
    setBusy(true);setError('');setNotice('');
    try{
      const result=await api<CalendarResponse>('google/calendar/sync',{method:'POST',body:JSON.stringify(range)});
      setEvents(result.events);setSettings(old=>({...old,lastSyncedAt:result.lastSyncedAt||old.lastSyncedAt}));
      setNotice(`${result.events.length} calendar events loaded; ${result.synced||0} confirmed deadlines synchronized.`);
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  async function disconnect(){
    setBusy(true);setError('');setNotice('');
    try{await api('google/calendar/disconnect',{method:'POST'});setEvents([]);setSettings({syncEnabled:false,lastSyncedAt:settings.lastSyncedAt});window.location.reload();}
    catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  const connected=connection.googleCalendar===true;
  const oauthError=params.get('googleCalendarError');
  return <>
    <Card title="Google Calendar" action={<Badge color={connected?'mint':'peach'}>{connected?'Connected':'Disconnected'}</Badge>}>
      {!connected?<><p>Connect Google Meet first, then grant separate, incremental access to your primary Google Calendar. ChronoSync never writes task deadlines until you opt in.</p><div className="controls">{connection.google?<button className="primary" disabled={busy} onClick={()=>{window.location.href='/api/google/calendar/connect';}}>Connect Google Calendar</button>:<button disabled={!connection.googleConfigured} onClick={()=>{window.location.href='/api/google/connect';}}>Connect Google Meet</button>}</div></>:<>
        <div className="controls"><button className="primary" disabled={busy} onClick={()=>void syncNow()}>{busy?'Syncing…':'Sync Now'}</button><button disabled={busy||!connection.googleConfigured} onClick={()=>{window.location.href='/api/google/calendar/connect';}}>Reconnect Google Calendar</button><button disabled={busy} onClick={()=>void disconnect()}>Disconnect Google Calendar</button></div>
        <label className="toggle calendar-sync-optin"><input type="checkbox" checked={settings.syncEnabled} disabled={busy} onChange={event=>void toggleSync(event.target.checked)}/>Automatically synchronize my confirmed task deadlines</label>
        <p className="notice">Only ChronoSync-created task events on your primary calendar are updated. Existing Google meetings are read-only here. {settings.lastSyncedAt?`Last synced ${new Date(settings.lastSyncedAt).toLocaleString()}.`:'Not synced yet.'}</p>
        {notice&&<p role="status">{notice}</p>}
      </>}
      {connection.googleCalendar&&events.length===0&&<p>No Google Calendar meetings in this date range.</p>}
      {(error||oauthError)&&<p className="error" role="alert">{error||oauthError}</p>}
    </Card>
    <Calendar today={today} date={date} onDate={onDate} projects={projects} tasks={tasks} meetings={meetings} onTask={onTask} onMeeting={onMeeting} monthly={monthly} googleEvents={events}/>
  </>;
}
