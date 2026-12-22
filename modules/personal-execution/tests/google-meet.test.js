import {test} from 'node:test';
import assert from 'node:assert/strict';
import {meetingCode,listConferences,collectTranscript,importGoogleMeeting,startWatch,stopWatch} from '../google-meet.js';

// Simulated Google API responses. They never represent a successfully connected Google account.
const record={name:'conferenceRecords/record-1',startTime:'2026-12-22T08:00:00Z',endTime:'2026-12-22T09:00:00Z'};
const transcript={name:`${record.name}/transcripts/transcript-1`,state:'FILE_GENERATED'};
const own=`${record.name}/participants/self`,other=`${record.name}/participants/other`;
const entries=[{name:`${transcript.name}/entries/1`,participant:own,text:"I'll review the release by 2026-12-24.",startTime:'2026-12-22T08:10:00Z',endTime:'2026-12-22T08:10:03Z'},{name:`${transcript.name}/entries/2`,participant:other,text:'I will distribute notes.',startTime:'2026-12-22T08:11:00Z',endTime:'2026-12-22T08:11:03Z'}];
const session={id:'mock-session',sub:'12345',validUntil:Date.now()+3600000};
const target={employee:{accountId:'jira-employee',name:'Employee'}};
const calls=[];
async function fixture(_session,path,params){
  calls.push({path,params});
  if(path==='conferenceRecords')return {conferenceRecords:[record]};
  if(path===`${record.name}/participants`)return {participants:[{name:own,signedinUser:{user:'users/12345',displayName:'Employee'}},{name:other,signedinUser:{user:'users/67890',displayName:'Colleague'}}]};
  if(path===`${record.name}/transcripts`)return {transcripts:[transcript]};
  if(path===`${transcript.name}/entries`)return params.pageToken?{transcriptEntries:[entries[1]]}:{transcriptEntries:[entries[0]],nextPageToken:'next'};
  throw new Error('Unexpected mocked request');
}
test('Google Meet code is validated and used in official conference filter',async()=>{assert.equal(meetingCode('https://meet.google.com/abc-mnop-xyz?authuser=0'),'abc-mnop-xyz');assert.throws(()=>meetingCode('https://example.com/abc-mnop-xyz'));await listConferences(session,'abc-mnop-xyz',fixture);assert.equal(calls.at(-1).params.filter,'space.meeting_code = "abc-mnop-xyz"');});
test('imports all transcript pages with identity, timestamp, and source reference',async()=>{const meeting=await collectTranscript(session,record,'abc-mnop-xyz','Real meeting','ABC',fixture);assert.equal(meeting.googleMeet.entries.length,2);assert.equal(meeting.googleMeet.entries[0].googleUser,'users/12345');assert.equal(meeting.sourceReference,'https://meet.google.com/abc-mnop-xyz');assert.match(meeting.transcript,/Employee: I'll review/);const initial=importGoogleMeeting({meetings:[],tasks:[]},meeting,session,target.employee);assert.equal(initial.tasks.length,2);assert.equal(initial.tasks[0].assigneeId,'jira-employee');assert.equal(initial.tasks[0].dueDate,'2026-12-24');assert.equal(initial.tasks[0].history[0].sourceEntryId,entries[0].name);assert.equal(initial.tasks[0].confirmationStatus,'pending');assert.equal(initial.tasks[1].assigneeId,null);assert.equal(importGoogleMeeting(initial,meeting,session,target.employee),initial);});
test('transcripts are not imported before file generation',async()=>{const waiting=await collectTranscript(session,record,'abc-mnop-xyz','Waiting','ABC',async()=>({transcripts:[{...transcript,state:'ENDED'}]}));assert.equal(waiting,null);});
test('watch imports a completed authorized meeting into the employee workspace',async()=>{let stored={meetings:[],tasks:[]};const watch=await startWatch(session,target,{link:'abc-mnop-xyz',title:'Planning',projectId:'ABC',recordId:record.name,authorized:true},async (_target,meeting,google)=>{stored=importGoogleMeeting(stored,meeting,google,target.employee);},fixture);assert.equal(watch.status,'imported');assert.equal(stored.meetings.length,1);assert.equal(stored.tasks[0].assigneeId,target.employee.accountId);});
test('watch waits for an ongoing meeting and requires authorization',async()=>{const active={...record,endTime:undefined};const request=async()=>({conferenceRecords:[active]});await assert.rejects(startWatch(session,target,{link:'abc-mnop-xyz',title:'Active',projectId:'ABC'},async()=>{},request),/authorization/);const watch=await startWatch(session,target,{link:'abc-mnop-xyz',title:'Active',projectId:'ABC',authorized:true},async()=>assert.fail('ongoing meeting must not import'),request);assert.equal(watch.status,'in-meeting');stopWatch(session,watch.id);});

test('direct request to a uniquely identified employee becomes a pending task',async()=>{const meeting=await collectTranscript(session,record,'abc-mnop-xyz','Meeting','ABC',fixture);meeting.googleMeet.entries=[{...meeting.googleMeet.entries[1],text:'Employee, please check the schedule by 2026-12-23.'}];const state=importGoogleMeeting({meetings:[],tasks:[]},meeting,session,target.employee);assert.equal(state.tasks[0].title,'check the schedule');assert.equal(state.tasks[0].assigneeId,'jira-employee');assert.equal(state.tasks[0].confirmationStatus,'pending');});
