import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeSemantically,groqSchema} from '../groq-analysis.js';
import {extract,reconcileMeeting,personalTasks} from '../src/index.js';
import {meeting,members} from './fixtures/contextual-meeting.js';

const env={GROQ_API_KEY:'fixture-only',GROQ_FREE_TIER_CONFIRMED:'true'};
const context={members};
function validate(tasks){
  assert.equal(tasks.length,6);
  const jira=tasks.find(task=>/jira/i.test(task.title));
  assert.equal(jira.assigneeId,'fixture:hazel');
  assert.equal(jira.dueDate,'2026-12-29');
  assert.ok(jira.history.some(item=>item.instructionType==='deadline-revision'));
  const loom=tasks.filter(task=>/loom/i.test(task.title));
  assert.equal(loom.length,1);
  assert.equal(loom[0].assigneeId,'fixture:deon');
  assert.ok(loom[0].history.some(item=>item.instructionType==='delegation'));
  assert.equal(tasks.filter(task=>task.assigneeId==='fixture:aahana').length,2);
  assert.equal(tasks.filter(task=>task.assigneeId==='fixture:deon').length,3);
  assert.ok(tasks.every(task=>task.confirmationStatus==='pending'&&task.sourceExcerpt&&meeting.transcript.includes(task.sourceExcerpt)));
  assert.ok(!tasks.some(task=>/redesign/i.test(task.title)));
}

test('six-commitment regression: fallback, pending visibility and reprocessing',async()=>{
  const result=await analyzeSemantically(meeting,context,{env});
  assert.equal(result.analysisProvider,'local');
  validate(result.commitments);
  const persisted=reconcileMeeting([],result.commitments,meeting.meetingId);
  assert.equal(personalTasks(persisted,'fixture:hazel','2026-12-22').length,1);
  assert.equal(reconcileMeeting(persisted,result.commitments,meeting.meetingId).length,6);
});

test('Groq request uses strict schema, requires consent and validates real transcript evidence',async()=>{
  const rows=extract(meeting,context).map(task=>({title:task.title,ownerName:task.assigneeName,existingCommitmentId:null,dueDate:task.dueDate,priority:task.priority,confidence:.95,evidence:task.history.map(item=>({text:item.text,kind:item.instructionType,previousOwnerName:item.previousAssigneeName||null}))}));
  let calls=0;
  const client={chat:{completions:{create:async request=>{
    calls++;
    assert.equal(request.model,'openai/gpt-oss-120b');
    assert.equal(request.response_format.json_schema.strict,true);
    assert.deepEqual(request.response_format.json_schema.schema,groqSchema);
    return {choices:[{finish_reason:'stop',message:{content:JSON.stringify({summary:'Six commitments',decisions:[],commitments:rows})}}]};
  }}}};
  await analyzeSemantically(meeting,context,{env,client});
  await analyzeSemantically(meeting,context,{authorized:true,env:{...env,GROQ_FREE_TIER_CONFIRMED:'false'},client});
  assert.equal(calls,0);
  const result=await analyzeSemantically(meeting,context,{authorized:true,env,client});
  assert.equal(calls,1);
  assert.equal(result.analysisProvider,'groq',result.analysisWarning);
  validate(result.commitments);
  const detector=rows.find(row=>/Drift Detector/.test(row.title));
  const baseline=rows.find(row=>/baseline/.test(row.title));
  detector.title='Project Drift Detector and version-controlled baseline of original client requirements';
  detector.dueDate='2026-12-28';
  rows.splice(rows.indexOf(baseline),1);
  rows.unshift({title:'ChronoSync integration',ownerName:'Deon',existingCommitmentId:null,dueDate:'2026-12-30',priority:null,confidence:.95,evidence:[{text:'Deon: We need to complete the ChronoSync integration before December 30.',kind:'commitment',previousOwnerName:null}]});
  const split=await analyzeSemantically(meeting,context,{authorized:true,env,client});
  assert.equal(split.analysisProvider,'groq',split.analysisWarning);
  validate(split.commitments);
  rows[1].evidence[0].text='invented evidence';
  const fallback=await analyzeSemantically(meeting,context,{authorized:true,env,client});
  assert.equal(fallback.analysisProvider,'local');
  validate(fallback.commitments);
});
