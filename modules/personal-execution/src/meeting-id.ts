import type {Meeting} from './index.js';

export function stableMeetingId(meeting:Pick<Meeting,'title'|'date'|'sourceReference'|'transcript'|'projectId'>):string{
  const value=[meeting.title,meeting.date,meeting.sourceReference,meeting.projectId||'',meeting.transcript].join('\u001f');
  let first=2166136261,second=0x9e3779b9;
  for(let index=0;index<value.length;index++){const code=value.charCodeAt(index);first=Math.imul(first^code,16777619);second=Math.imul(second^code,2246822519);}
  return `meeting-${(first>>>0).toString(16).padStart(8,'0')}${(second>>>0).toString(16).padStart(8,'0')}`;
}
