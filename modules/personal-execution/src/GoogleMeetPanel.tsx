import {useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Badge,Card,Empty} from './components';
import {api,meetWatches,type Connection,type MeetConference,type MeetWatch,type Workspace} from './data';

const statusLabels:Record<string,string>={
  'waiting-meeting':'Waiting for meeting',
  'in-meeting':'Meeting in progress',
  'waiting-transcript':'Waiting for transcript',
  imported:'Imported to dashboard',
  cancelled:'Stopped',
  expired:'Expired — reconnect and retry',
  error:'Needs attention',
};

function meetUrl(input:string){
  const raw=input.trim();
  if(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(raw))return `https://meet.google.com/${raw.toLowerCase()}`;
  try{const url=new URL(raw);if(url.protocol==='https:'&&url.hostname==='meet.google.com'&&/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(url.pathname))return `https://meet.google.com${url.pathname.toLowerCase()}`;}catch{}
  return null;
}

export function GoogleMeetPanel({connection,workspace,onOpenMeeting,onRefresh}:{connection:Connection;workspace:Workspace;onOpenMeeting:(id:string)=>void;onRefresh:()=>void}){
  const [params]=useSearchParams();
  const [link,setLink]=useState(''),[title,setTitle]=useState(''),[project,setProject]=useState(workspace.projects[0]?.id||''),[records,setRecords]=useState<MeetConference[]>([]),[recordId,setRecordId]=useState(''),[watches,setWatches]=useState<MeetWatch[]>([]),[authorized,setAuthorized]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const url=meetUrl(link);
  const oauthError=params.get('googleError');
  const refresh=async()=>{setWatches(await meetWatches());};
  useEffect(()=>{
    if(!connection.google)return;
    let cancelled=false;
    const load=()=>meetWatches().then(items=>{if(!cancelled)setWatches(items);}).catch(e=>{if(!cancelled)setError(e.message);});
    void load();const interval=setInterval(()=>void load(),15000);
    return ()=>{cancelled=true;clearInterval(interval);};
  },[connection.google]);
  async function perform(action:()=>Promise<void>){setLoading(true);setError('');try{await action();}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setLoading(false);}}
  const search=()=>perform(async()=>{setRecords(await api<MeetConference[]>(`google/conferences?link=${encodeURIComponent(link)}`));setRecordId('');});
  const watch=()=>perform(async()=>{if(!authorized||!url)throw new Error('Confirm authorization and enter a valid meeting link.');await api<MeetWatch>('google/watches',{method:'POST',body:JSON.stringify({link:url,title,projectId:project||null,recordId:recordId||undefined,authorized,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone})});await refresh();});
  return <Card title="Google Meet assistant" action={<Badge color={connection.google?'mint':'peach'}>{connection.google?'Connected':'Disconnected'}</Badge>}>
    {oauthError&&<p role="alert" className="error">{oauthError}</p>}
    {!connection.google?<div className="meet-connection"><p>Connect your Google account only if you want to track conferences or import available native transcripts. Browser recording and local transcription are available below without Google Workspace transcript access.</p><button className="primary" disabled={!connection.googleConfigured} onClick={()=>{location.href='/api/google/connect';}}>Connect Google Meet</button>{!connection.googleConfigured&&<small>Google OAuth configuration is required for conference tracking and native transcript import.</small>}</div>:<>
      <div className="meet-controls"><label>Google Meet link<input value={link} placeholder="https://meet.google.com/abc-mnop-xyz" onChange={e=>{setLink(e.target.value);setRecords([]);setRecordId('');}}/></label><label>Meeting title<input value={title} placeholder="Sprint planning" onChange={e=>setTitle(e.target.value)}/></label><label>Project<select value={project} onChange={e=>setProject(e.target.value)}><option value="">Unspecified</option>{workspace.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
      <div className="controls"><a className={`meet-join ${!url?'disabled':''}`} href={url||undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!url}>Join Google Meet ↗</a><button disabled={!url||loading} onClick={()=>void search()}>Find past meetings</button><button disabled={!connection.googleConfigured} onClick={()=>{location.href='/api/google/connect';}}>Reconnect Google Meet</button><button onClick={()=>void perform(async()=>{await api('google/disconnect',{method:'POST'});onRefresh();})}>Disconnect Google</button></div>
      {records.length>0&&<label className="meet-record">Conference instance<select value={recordId} onChange={e=>setRecordId(e.target.value)}><option value="">Current or next meeting</option>{records.map(record=><option key={record.name} value={record.name}>{new Date(record.startTime).toLocaleString()} {record.endTime?'· ended':'· active'}</option>)}</select></label>}
      <label className="meet-consent"><input type="checkbox" checked={authorized} onChange={e=>setAuthorized(e.target.checked)}/>I am authorized to access this meeting and its transcript.</label>
      <button className="primary" disabled={!url||!authorized||loading} onClick={()=>void watch()}>{loading?'Working…':recordId?'Import selected conference':'Watch for transcript'}</button>
      <p className="notice">Native transcript import is optional and works only when Google makes a transcript available. If it is unavailable, join normally and use the local browser recording controls below. ChronoSync does not autonomously join meetings.</p>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="meet-watches"><h3>Tracked meetings</h3>{watches.map(item=><div className="history-item" key={item.id}><div><strong>{item.title||item.code}</strong><small>{item.message||item.code}</small></div><Badge color={item.status==='imported'?'mint':item.status==='error'?'coral':'lavender'}>{statusLabels[item.status]||item.status}</Badge>{item.meetingId&&item.employeeId===workspace.employee.accountId?<button onClick={()=>onOpenMeeting(item.meetingId!)}>Open meeting</button>:!['cancelled','expired','error'].includes(item.status)&&<button disabled={loading} onClick={()=>void perform(async()=>{await api('google/stop',{method:'POST',body:JSON.stringify({id:item.id})});await refresh();})}>Stop</button>}</div>)}{!watches.length&&<Empty>No tracked Google Meet conferences.</Empty>}</div>
    </>}
  </Card>;
}
