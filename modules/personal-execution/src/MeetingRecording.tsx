import {useEffect,useRef,useState} from 'react';
import {api} from './data';

export type TranscriptSegment={startTime:number;endTime:number;text:string};
type Job={id:string;status:'queued'|'converting'|'transcribing'|'completed'|'error';transcript:string;segments:TranscriptSegment[];error:string|null};

function formatDuration(seconds:number){
  return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}

export function MeetingRecording({onTranscriptReady}:{onTranscriptReady:(transcript:string,segments:TranscriptSegment[],jobId:string)=>void}){
  const [consent,setConsent]=useState(false),[starting,setStarting]=useState(false),[recording,setRecording]=useState(false),[uploading,setUploading]=useState(false),[seconds,setSeconds]=useState(0),[job,setJob]=useState<Job|null>(null),[error,setError]=useState('');
  const displayRef=useRef<MediaStream|null>(null),micRef=useRef<MediaStream|null>(null),mixedRef=useRef<MediaStream|null>(null),contextRef=useRef<AudioContext|null>(null),recorderRef=useRef<MediaRecorder|null>(null),chunksRef=useRef<Blob[]>([]),startedRef=useRef(0),mountedRef=useRef(false),stopRef=useRef<()=>void>(()=>{});
  const callbackRef=useRef(onTranscriptReady),deliveredRef=useRef(new Set<string>());
  callbackRef.current=onTranscriptReady;
  useEffect(()=>{if(job?.status==='completed'&&!deliveredRef.current.has(job.id)){deliveredRef.current.add(job.id);callbackRef.current(job.transcript,job.segments,job.id);}},[job?.id,job?.status]);
  const release=()=>{
    for(const stream of [displayRef.current,micRef.current,mixedRef.current])stream?.getTracks().forEach(track=>track.stop());
    displayRef.current=null;micRef.current=null;mixedRef.current=null;
    const context=contextRef.current;contextRef.current=null;
    if(context&&context.state!=='closed')void context.close().catch(()=>{});
  };
  useEffect(()=>{
    mountedRef.current=true;
    return ()=>{
      mountedRef.current=false;
      const recorder=recorderRef.current;recorderRef.current=null;
      if(recorder){recorder.ondataavailable=null;recorder.onstop=null;recorder.onerror=null;if(recorder.state!=='inactive')recorder.stop();}
      release();
    };
  },[]);
  useEffect(()=>{
    if(!recording)return;
    const timer=setInterval(()=>setSeconds(Math.floor((Date.now()-startedRef.current)/1000)),500);
    return()=>clearInterval(timer);
  },[recording]);
  useEffect(()=>{
    if(!job||!['queued','converting','transcribing'].includes(job.status))return;
    let cancelled=false,timer:ReturnType<typeof setTimeout>;
    const check=async()=>{
      try{
        const latest=await api<Job>(`transcriptions/${job.id}`);
        if(cancelled)return;
        setJob(latest);setError('');
        if(latest.status==='completed')return;
        if(latest.status==='error'){setError(latest.error||'Local transcription failed.');return;}
        timer=setTimeout(()=>void check(),1200);
      }catch(e){if(!cancelled){setError(e instanceof Error?e.message:String(e));timer=setTimeout(()=>void check(),3000);}}
    };
    void check();
    return()=>{cancelled=true;clearTimeout(timer);};
  },[job?.id,job?.status]);
  async function upload(blob:Blob){
    setJob(null);setError('');setSeconds(0);setUploading(true);
    try{
      const response=await fetch('/api/transcriptions',{method:'POST',credentials:'same-origin',headers:{'Content-Type':blob.type||'audio/webm'},body:blob});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||`Upload failed (${response.status}).`);
      if(mountedRef.current)setJob(result as Job);
    }catch(e){if(mountedRef.current)setError(e instanceof Error?e.message:String(e));}
    finally{if(mountedRef.current)setUploading(false);}
  }
  function stopRecording(){
    const recorder=recorderRef.current;
    if(!recorder||recorder.state==='inactive'){release();setRecording(false);setConsent(false);return;}
    recorder.stop();
  }
  stopRef.current=stopRecording;
  async function startRecording(){
    setError('');setJob(null);setSeconds(0);setStarting(true);
    if(!consent){setError('Confirm that all participants have consented before recording.');setStarting(false);return;}
    if(!navigator.mediaDevices?.getDisplayMedia||!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){setError('This browser does not support tab audio recording. Use a current Chromium-based browser over localhost or HTTPS.');setStarting(false);return;}
    try{
      const context=new AudioContext();contextRef.current=context;
      const contextReady=context.resume().then(()=>null,error=>error);
      const display=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});
      displayRef.current=display;
      if(!mountedRef.current){release();return;}
      if(!display.getAudioTracks().length)throw new Error('No shared-tab audio is available. In the browser picker, select the Google Meet tab and enable Share tab audio.');
      const microphone=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      micRef.current=microphone;
      if(!mountedRef.current){release();return;}
      if(!microphone.getAudioTracks().length)throw new Error('The microphone did not provide an audio track.');
      const resumeError=await contextReady;if(resumeError)throw resumeError;
      if(context.state!=='running')await context.resume();
      const mixed=context.createMediaStreamDestination();mixedRef.current=mixed.stream;
      context.createMediaStreamSource(display).connect(mixed);
      context.createMediaStreamSource(microphone).connect(mixed);
      const mimeType=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
      const recorder=new MediaRecorder(mixed.stream,{...(mimeType?{mimeType}:{}),audioBitsPerSecond:96000});
      recorderRef.current=recorder;chunksRef.current=[];
      recorder.ondataavailable=event=>{if(event.data.size)chunksRef.current.push(event.data);};
      recorder.onerror=()=>{setError('The browser could not record the selected audio.');if(recorder.state!=='inactive')recorder.stop();};
      recorder.onstop=()=>{
        recorderRef.current=null;
        const blob=new Blob(chunksRef.current,{type:recorder.mimeType||'audio/webm'});
        chunksRef.current=[];release();
        if(mountedRef.current){setRecording(false);setConsent(false);if(blob.size)void upload(blob);else setError('No audio was captured. Check the selected Meet tab and microphone.');}
      };
      const onCaptureEnded=()=>{if(mountedRef.current&&recorder.state==='recording'){setError('Meet tab audio or sharing ended; the recording was stopped.');stopRef.current();}};
      [...display.getVideoTracks(),...display.getAudioTracks()].forEach(track=>track.addEventListener('ended',onCaptureEnded));
      if(display.getTracks().some(track=>track.readyState==='ended'))throw new Error('The selected tab audio ended before recording could start.');
      startedRef.current=Date.now();recorder.start(1000);setRecording(true);
      setStarting(false);
    }catch(e){
      release();setRecording(false);
      if(mountedRef.current){setStarting(false);setError(e instanceof Error?e.message:'Could not start recording. Check browser permissions.');}
    }
  }
  const status=job?.status==='queued'?'Waiting for the local transcription worker…':job?.status==='converting'?'Converting audio locally…':job?.status==='transcribing'?'Transcribing locally with whisper.cpp…':job?.status==='completed'?'Transcript ready for review.':null;
  return <section className="recording-panel" aria-label="Local meeting recording">
    <strong>Record Google Meet audio locally</strong>
    <p>Choose the Meet browser tab with tab audio enabled. Tab audio and your microphone are mixed on this device; the audio is sent only to this local server for transcription.</p>
    <label className="meet-consent"><input type="checkbox" checked={consent} disabled={recording||starting} onChange={event=>setConsent(event.target.checked)}/>I have informed all participants and received consent to record and transcribe this meeting.</label>
    {!recording?<button type="button" className="primary" disabled={!consent||starting||uploading||!!job&&['queued','converting','transcribing'].includes(job.status)} onClick={()=>void startRecording()}>{starting?'Requesting recording permissions…':'Start recording'}</button>:<button type="button" onClick={stopRecording}>Stop recording · {formatDuration(seconds)}</button>}
    {recording&&<p role="status" className="recording-status"><span aria-hidden="true">●</span> Recording tab audio and microphone · {formatDuration(seconds)}</p>}
    {uploading&&<p role="status">Uploading to the local transcription server…</p>}
    {status&&<p role="status">{status}</p>}
    {error&&<p role="alert" className="error">{error}</p>}
  </section>;
}
