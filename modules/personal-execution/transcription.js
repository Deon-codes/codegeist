import {spawn} from 'node:child_process';
import {createWriteStream} from 'node:fs';
import {access,mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, isAbsolute, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {randomUUID} from 'node:crypto';
import {allowedOrigins} from './origins.js';

const moduleDirectory=dirname(fileURLToPath(import.meta.url));
const maxUploadBytes=100*1024*1024;
const allowedTypes=new Set(['audio/webm','audio/ogg','audio/mp4','audio/wav','audio/x-wav']);
const terminal=status=>status==='completed'||status==='error';
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const configuredPath=value=>{
  if(!value)return '';
  return isAbsolute(value)||value.includes('/')||value.includes('\\')?resolve(moduleDirectory,value):value;
};

function settings(env=process.env){
  return {
    whisperPath:configuredPath(env.WHISPER_CPP_PATH||'whisper-cli'),
    ffmpegPath:configuredPath(env.FFMPEG_PATH||'ffmpeg'),
    modelPath:resolve(moduleDirectory,env.WHISPER_MODEL_PATH||'models\\ggml-base.bin'),
  };
}

function parseTime(value){
  if(Number.isFinite(value))return value;
  if(typeof value!=='string')return null;
  const match=/^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{1,3})$/.exec(value);
  if(!match)return null;
  return ((Number(match[1])*3600+Number(match[2])*60+Number(match[3]))*1000)+Number(match[4].padEnd(3,'0'));
}

export function parseWhisperResult(result){
  const raw=Array.isArray(result?.transcription)?result.transcription:[];
  const segments=raw.flatMap(item=>{
    const text=typeof item?.text==='string'?item.text.trim():'';
    const startTime=parseTime(item?.offsets?.from)??parseTime(item?.timestamps?.from);
    const endTime=parseTime(item?.offsets?.to)??parseTime(item?.timestamps?.to);
    return text&&startTime!==null&&endTime!==null&&endTime>=startTime?[{startTime,endTime,text}]:[];
  });
  if(!segments.length)throw new Error('Local transcription produced no timestamped speech. Check the recording and model language support.');
  return segments;
}

function runCommand(executable,args,timeoutMs=30*60*1000){
  return new Promise((resolvePromise,reject)=>{
    const child=spawn(executable,args,{windowsHide:true,stdio:['ignore','ignore','pipe']});
    let stderr='';
    const timer=setTimeout(()=>{child.kill();reject(new Error('Local audio processing timed out.'));},timeoutMs);
    child.stderr.setEncoding('utf8');
    child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-6000);});
    child.once('error',error=>{clearTimeout(timer);reject(new Error(`Could not start local audio processing: ${error.message}`));});
    child.once('close',code=>{
      clearTimeout(timer);
      if(code===0)resolvePromise();
      else reject(new Error(`Local audio processing failed${stderr.trim()?`: ${stderr.trim().slice(-1200)}`:` (exit ${code})`}.`));
    });
  });
}

export function createTranscriptionService({env=process.env,run=runCommand,tempRoot=tmpdir()}={}){
  const jobs=new Map(),queue=[];
  let running=false,uploads=0;

  async function process(job){
    job.status='converting';job.updatedAt=new Date().toISOString();
    let transcript='',segments=[],failure='';
    try{
      const {whisperPath,ffmpegPath,modelPath}=settings(env);
      try{await access(modelPath);}catch{throw new Error('Whisper model is missing. Run setup-local-transcription.ps1 or set WHISPER_MODEL_PATH.');}
      const input=resolve(job.directory,'recording.audio');
      const wav=resolve(job.directory,'recording.wav');
      const outputPrefix=resolve(job.directory,'transcript');
      await run(ffmpegPath,['-nostdin','-hide_banner','-loglevel','error','-y','-i',input,'-ar','16000','-ac','1','-c:a','pcm_s16le',wav]);
      job.status='transcribing';job.updatedAt=new Date().toISOString();
      await run(whisperPath,['-m',modelPath,'-f',wav,'-l','auto','-oj','-of',outputPrefix]);
      const outputPath=`${outputPrefix}.json`;
      const info=await stat(outputPath);
      if(info.size>20*1024*1024)throw new Error('Local transcription output exceeded the processing limit.');
      const result=JSON.parse(await readFile(outputPath,'utf8'));
      segments=parseWhisperResult(result);
      transcript=segments.map(segment=>segment.text).join('\n');
    }catch(error){
      failure=error instanceof Error?error.message:'Local transcription failed.';
    }
    try{await rm(job.directory,{recursive:true,force:true});}
    catch{failure='Temporary transcription files could not be removed.';}
    if(failure){job.status='error';job.error=failure;}
    else{job.transcript=transcript;job.segments=segments;job.status='completed';}
    job.updatedAt=new Date().toISOString();
    pump();
  }

  function pump(){
    if(running)return;
    const job=queue.shift();
    if(!job)return;
    running=true;
    void process(job).finally(()=>{running=false;pump();});
  }

  async function upload(stream,contentType){
    if(!allowedTypes.has(contentType.toLowerCase()))throw fail('Upload a browser-recorded audio file (WebM, Ogg, MP4 or WAV).',415);
    if([...jobs.values()].filter(job=>!terminal(job.status)).length+uploads>=3)throw fail('Local transcription is busy. Wait for the current recording to finish.',429);
    uploads++;
    let directory;
    try{
      directory=await mkdtemp(resolve(tempRoot,'chronosync-audio-'));
      const input=resolve(directory,'recording.audio');
      let size=0;
      await pipeline(stream,new Transform({transform(chunk,encoding,callback){size+=chunk.length;if(size>maxUploadBytes){callback(fail('Recording exceeds the 100 MB upload limit.',413));return;}callback(null,chunk);}}),createWriteStream(input,{flags:'wx',mode:0o600}));
      if(size===0)throw fail('The recorded audio is empty.');
      const now=new Date().toISOString();
      const job={id:randomUUID(),directory,status:'queued',createdAt:now,updatedAt:now,transcript:'',segments:[],error:null};
      jobs.set(job.id,job);
      queue.push(job);
      pump();
      return publicJob(job);
    }catch(error){if(directory)await rm(directory,{recursive:true,force:true});throw error;}
    finally{uploads--;}
  }

  function publicJob(job){
    return {id:job.id,status:job.status,createdAt:job.createdAt,updatedAt:job.updatedAt,transcript:job.transcript,segments:job.segments,error:job.error};
  }

  function get(id){
    const job=jobs.get(id);
    if(!job)throw fail('Transcription job not found or expired.',404);
    return publicJob(job);
  }

  const cleanup=setInterval(()=>{
    const expired=Date.now()-60*60*1000;
    for(const [id,job] of jobs)if(terminal(job.status)&&Date.parse(job.updatedAt)<expired)jobs.delete(id);
  },10*60*1000);
  cleanup.unref?.();

  return {upload,get};
}

const service=createTranscriptionService();

const owners=new Map();
/** A transcript can only be read by the person who uploaded the recording. */
export async function handleTranscriptionApi(req,res,url,userId=null){
  const origin=req.headers.origin;
  if(origin&&!allowedOrigins.has(origin))throw fail('Invalid request origin.',403);
  if(url.pathname==='/api/transcriptions'&&req.method==='POST'){
    if(!allowedOrigins.has(origin))throw fail('Transcription uploads must come from the local ChronoSync app.',403);
    const contentType=String(req.headers['content-type']||'').split(';',1)[0].trim();
    const length=Number(req.headers['content-length']||0);
    if(length>maxUploadBytes)throw fail('Recording exceeds the 100 MB upload limit.',413);
    const job=await service.upload(req,contentType);
    owners.set(job.id,userId);setTimeout(()=>owners.delete(job.id),3*60*60*1000).unref();
    res.writeHead(202,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify(job));
    return true;
  }
  const match=/^\/api\/transcriptions\/([a-f0-9-]+)$/.exec(url.pathname);
  if(match&&req.method==='GET'){
    if(owners.has(match[1])&&owners.get(match[1])!==userId)throw fail('Transcription job not found or expired.',404);
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify(service.get(match[1])));
    return true;
  }
  return false;
}
