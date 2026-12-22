import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {Readable} from 'node:stream';
import {createTranscriptionService,parseWhisperResult} from '../transcription.js';
import {processMeetingIntelligence} from '../src/analysis.ts';
import {confirm,personalTasks,reconcile,syncJira} from '../src/index.js';

test('parses whisper.cpp JSON timestamps and ignores malformed segments',()=>{
  assert.deepEqual(parseWhisperResult({transcription:[
    {offsets:{from:1250,to:3750},text:' Review the plan. '},
    {timestamps:{from:'00:00:04,000',to:'00:00:05,500'},text:'I will follow up.'},
    {offsets:{from:4,to:2},text:'invalid'},
  ]}),[
    {startTime:1250,endTime:3750,text:'Review the plan.'},
    {startTime:4000,endTime:5500,text:'I will follow up.'},
  ]);
  assert.throws(()=>parseWhisperResult({transcription:[]}),/no timestamped speech/);
});

test('local transcription output flows through evidence, reconciliation, confirmation and Jira sync',async()=>{
  const root=await mkdtemp(resolve(tmpdir(),'chronosync-test-'));
  try{
    const model=resolve(root,'ggml-base.bin');
    await writeFile(model,'test model');
    const service=createTranscriptionService({
      env:{WHISPER_CPP_PATH:'whisper-cli',FFMPEG_PATH:'ffmpeg',WHISPER_MODEL_PATH:model},
      tempRoot:root,
      run:async(executable,args)=>{
        if(executable==='ffmpeg'){await writeFile(args[args.length-1],'wav');return;}
        const output=args[args.indexOf('-of')+1];
        await writeFile(`${output}.json`,JSON.stringify({transcription:[{offsets:{from:1000,to:4200},text:'I will review the API by 2026-12-24.'}]}));
      },
    });
    const submitted=await service.upload(Readable.from([Buffer.from('local audio')]),'audio/webm');
    let result=submitted;
    for(let attempt=0;attempt<100&&!['completed','error'].includes(result.status);attempt++){
      await new Promise(resolvePromise=>setTimeout(resolvePromise,10));
      result=service.get(submitted.id);
    }
    assert.equal(result.status,'completed');
    assert.equal(result.transcript,'I will review the API by 2026-12-24.');
    assert.deepEqual(result.segments,[{startTime:1000,endTime:4200,text:result.transcript}]);
    assert.deepEqual(await readdir(root),['ggml-base.bin']);

    const meeting={meetingId:'local-recording',title:'Planning',date:'2026-12-22',projectId:'PROJECT-1',sourceReference:'Local browser recording',transcript:result.transcript,transcriptSegments:result.segments};
    const intelligence=await processMeetingIntelligence(meeting);
    assert.equal(intelligence.commitments.length,1);
    assert.equal(intelligence.commitments[0].assigneeId,null);
    assert.equal(intelligence.commitments[0].timestampMs,1000);
    assert.equal(intelligence.commitments[0].sourceExcerpt,'I will review the API by 2026-12-24.');
    assert.ok(intelligence.commitments[0].conflictFlags.includes('ambiguous ownership'));
    const reconciled=reconcile([],intelligence.commitments);
    const confirmed=confirm(reconciled[0],{assigneeId:'employee-1',projectId:'PROJECT-1',dueDate:'2026-12-24',priority:null});
    const synced=await syncJira(confirmed,{find:async()=>[],upsert:async()=> 'DEMO-1'});
    assert.equal(synced.jiraIssueKey,'DEMO-1');
    assert.deepEqual(personalTasks([synced],'employee-1','2026-12-22'),[synced]);
  }finally{await rm(root,{recursive:true,force:true});}
});
