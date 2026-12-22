import {extract,reconcile} from './index.js';
export function dateOffset(offset = 0) {
  const date = new Date(); date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
export function mockAdapter() {
  const employee = {accountId:'demo-employee',name:'John'};
  const meeting = (id,title,projectId,offset,transcript) => ({meetingId:id,title,projectId,date:dateOffset(offset),sourceReference:`Mock meeting ${id}`,transcript,isMock:true});
  const meetings = [
    meeting('M-01','Sprint planning','Platform',0,`Action: Review API contract | assignee: demo-employee | due: ${dateOffset(0)} | priority: critical\nAction: Validate release checklist | assignee: demo-employee | due: ${dateOffset(2)} | priority: high`),
    meeting('M-02','Design handoff','Experience',0,`Action: Share dashboard feedback | assignee: demo-employee | due: ${dateOffset(3)} | priority: medium\nAction: Prepare accessibility notes | assignee: colleague | due: ${dateOffset(4)} | priority: low`),
    meeting('M-03','Client review','Platform',-2,`Action: Review API contract | assignee: demo-employee | due: ${dateOffset(-1)} | priority: high\nAction: Confirm launch scope | assignee: demo-employee | due: ${dateOffset(1)} | priority: high`),
    meeting('M-04','Project standup','Operations',-1,`Action: Publish meeting recap | assignee: demo-employee | due: ${dateOffset(-1)} | priority: low`)
  ];
  let tasks = reconcile([],meetings.flatMap(extract)).map(task => task.title === 'Publish meeting recap' ? {...task,status:'completed',confirmationStatus:'confirmed'} : task);
  const issues = new Map();
  return {isMock:true, employee:async()=>employee, meetings:async()=>[...meetings], commitments:async()=>tasks.map(task=>structuredClone(task)), save:async updated=>{tasks=structuredClone(updated);}, addMeeting:async entry=>{meetings.push(entry);}, jira:{find:async task=>issues.has(task.commitmentId) ? [issues.get(task.commitmentId)] : [],upsert:async(task,key)=>{const issue=issues.get(task.commitmentId) ?? key ?? `DEMO-${issues.size+1}`;issues.set(task.commitmentId,issue);return issue;}}};
}
