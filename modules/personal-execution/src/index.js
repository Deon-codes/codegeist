const priorities = ['critical', 'high', 'medium', 'low'];
const normalize = value => value.trim().toLowerCase().replace(/\s+/g, ' ');
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const identity = task => task.jiraIssueKey ? `jira:${task.jiraIssueKey}` : `${task.projectId ?? ''}:${normalize(task.title)}`;

const normalizeName = value => String(value||'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const actionVerbs = ['follow up','follow through','set up','work on','establish','ensure','use','maintain','handle','take care of','take responsibility for','complete','finish','build','implement','test','review','fix','write','create','send','share','email','distribute','prepare','deliver','update','deploy','investigate','research','check','document','design','migrate','integrate','validate','verify','analyze','analyse','schedule','contact','confirm','coordinate','assign','add','remove','refactor','configure','release','track','monitor'];
const verbPattern = actionVerbs.map(verb=>verb.replace(' ','\\s+')).join('|');
const namePattern = '([\\p{L}][\\p{L}\\p{M}.\'’ -]{0,59}?)';

function meetingDay(meeting,context){
  if(/^\d{4}-\d{2}-\d{2}$/.test(meeting.date))return meeting.date;
  const date=new Date(meeting.date);
  if(Number.isNaN(date.getTime()))return null;
  try{
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:meeting.timeZone||context.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  }catch{return null;}
}

function shiftDay(day,amount){
  const date=new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate()+amount);
  return date.toISOString().slice(0,10);
}

function parseDeadline(text,meeting,context){
  const base=meetingDay(meeting,context);
  if(!base)return {date:null,ambiguous:true,text};
  const monthNames='January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec';
  const datePattern=`(?:\\d{4}-\\d{2}-\\d{2}|(?:${monthNames})\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|day after tomorrow|tomorrow|today|(?:next|this)\\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|in\\s+(?:a|\\d+|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:days?|weeks?)|next week|end of (?:this|next) week|end of (?:this|next) month)`;
  const deadlinePattern=new RegExp(`\\b(?:by|on|due(?:\\s+on)?|until|deadline(?:\\s+(?:is|to))?)\\s+(${datePattern})\\b`,'i');
  const explicit=deadlinePattern.exec(text);
  const standalone=explicit||new RegExp(`\\b(${datePattern})\\b(?!['’]s)`,'i').exec(text);
  if(!standalone)return {date:null,ambiguous:/\b(?:someday|sometime|soon|later|asap|next week|next month|this weekend|end of (?:the )?(?:day|week|month)|end of (?:this|next) (?:week|month)|early next week|in a few days|in several days)\b/i.test(text),text};
  const value=explicit?explicit[1]:standalone[1];
  const normalized=value.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/,'$1');
  let date=null,ambiguous=false;
  if(/^\d{4}-\d{2}-\d{2}$/.test(normalized))date=validDate(normalized)?normalized:null;
  else if(normalized==='today')date=base;
  else if(normalized==='tomorrow')date=shiftDay(base,1);
  else if(normalized==='day after tomorrow')date=shiftDay(base,2);
  else{
    const inDays=/^in\s+(a|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?)$/.exec(normalized);
    if(inDays){const amount={a:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10}[inDays[1]]||Number(inDays[1]);date=shiftDay(base,amount*(inDays[2].startsWith('week')?7:1));}
    else if(/^(?:(?:next|this)\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/i.test(normalized)){
      const weekday=normalized.replace(/^(?:next|this)\s+/i,'').toLowerCase();
      const target=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(weekday);
      const current=new Date(`${base}T00:00:00Z`).getUTCDay();
      let days=(target-current+7)%7;
      if(/^next\s+/i.test(normalized)||!/^this\s+/i.test(normalized)&&days===0)days+=7;
      date=shiftDay(base,days);
    }else if(/\b(?:next week|end of (?:this|next) week|end of (?:this|next) month)\b/i.test(normalized))ambiguous=true;
    else{
      const match=new RegExp(`^(${monthNames})\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?$`,'i').exec(value);
      if(match){
        const month=['january','february','march','april','may','june','july','august','september','october','november','december'].findIndex(name=>name.startsWith(match[1].toLowerCase().slice(0,3)));
        let year=Number(match[3]||base.slice(0,4));
        const monthDay=`${year}-${String(month+1).padStart(2,'0')}-${String(Number(match[2])).padStart(2,'0')}`;
        if(!validDate(monthDay))ambiguous=true;
        else if(!match[3]&&monthDay<base)ambiguous=true;
        else date=monthDay;
      }else ambiguous=true;
    }
  }
  const start=explicit?explicit.index:standalone.index,end=explicit?explicit.index+explicit[0].length:standalone.index+standalone[0].length;
  const withoutDeadline=text.slice(0,start)+text.slice(end);
  return {date:ambiguous?null:date,ambiguous:ambiguous||!date,text:withoutDeadline};
}

function identityMatch(name,meeting,context){
  if(!name)return {member:null,name:null,flags:[]};
  const key=normalizeName(name);
  const members=(context.members||[]).filter(member=>member.active!==false&&member.accountId&&member.name&&(!meeting.projectId||!member.projectIds||member.projectIds.includes(meeting.projectId)));
  const byId=members.find(member=>member.accountId===name);
  if(byId)return {member:byId,name:byId.name,flags:[]};
  const mapped=(meeting.participantIdentities||[]).filter(identity=>normalizeName(identity.name)===key).map(identity=>({identity,member:members.find(member=>member.accountId===identity.accountId)})).filter(identity=>identity.member);
  if(new Set(mapped.map(item=>item.member.accountId)).size>1)return {member:null,name,flags:['ambiguous participant match']};
  if(mapped.length)return {member:mapped[0].member,name:mapped[0].identity.name,flags:[]};
  const candidates=new Map();
  for(const member of members){candidates.set(member.accountId,{member,name:member.name,labels:[member.name,...(member.aliases||[])]});}
  for(const participant of meeting.participantIdentities||[]){
    const candidate=candidates.get(participant.accountId);
    if(candidate)candidate.labels.push(participant.name);
  }
  for(const participant of meeting.participants||[]){
    const label=normalizeName(participant);
    if(![...candidates.values()].some(candidate=>candidate.labels.some(value=>normalizeName(value)===label||normalizeName(value).split(' ')[0]===label)))candidates.set(`unresolved:${label}`,{member:null,name:participant,labels:[participant]});
  }
  const all=[...candidates.values()];
  const exact=all.filter(candidate=>candidate.labels.some(label=>normalizeName(label)===key));
  const first=all.filter(candidate=>candidate.labels.some(label=>normalizeName(label).split(' ')[0]===key));
  const phonetic=word=>normalizeName(word).split(' ')[0].replace(/[aeiouyh]/g,'').replace(/(.)\1+/g,'$1');
  const similar=all.filter(candidate=>candidate.labels.some(label=>{const word=normalizeName(label).split(' ')[0];return key.length>=3&&word.length>=3&&key[0]===word[0]&&Math.abs(key.length-word.length)<=2&&phonetic(key).length>=2&&phonetic(key)===phonetic(word);}));
  const matches=exact.length?exact:first.length?first:similar;
  if(matches.length!==1)return {member:null,name,flags:matches.length>1?['ambiguous participant match']:[]};
  const match=matches[0];
  return {member:match.member,name:match.name,flags:!exact.length&&!first.length?[`uncertain participant match: ${name} → ${match.name}`]:[]};
}
export function resolveParticipantIdentity(name,meeting,context={}){return identityMatch(name,meeting,context);}
export function resolveMeetingDeadline(text,meeting,context={}){return parseDeadline(text,meeting,context);}
function resolveMember(name,meeting,context){return identityMatch(name,meeting,context).member;}

function statements(meeting){
  const raw=meeting.transcript;
  const segments=(meeting.transcriptSegments||[]).map(segment=>({...segment}));
  let segmentCursor=0;
  for(const segment of segments){const offset=raw.indexOf(segment.text,segmentCursor);segment.offset=offset<0?segmentCursor:offset;segmentCursor=segment.offset+segment.text.length;}
  // Keep an addressed request together, but separate independent obligations in a long Whisper sentence.
  const clause=/[,;]\s+|\s+and\s+/g;
  const obligation=/^(?:(?:also|then)\s*,?\s*)?(?:(?:you|we)\s+(?:also\s+)?(?:have\s+to|need\s+to|must|should)\b|(?:can|could|would)\s+you\b|please\b)/i;
  const separator=segments.length?/(?<=[.!?])\s+|\r?\n(?=\s*(?:[-*]\s*)?(?:Action(?: item)?|Task|Commitment|Decision)\s*:)/i:/(?<=[.!?])\s+|\r?\n/;
  const splitClauses=text=>{
    const parts=[];let start=0;
    for(const match of text.matchAll(clause)){
      const next=match.index+match[0].length;
      if(!obligation.test(text.slice(next)))continue;
      const preceding=text.slice(start,match.index);
      // A comma after a name or an introductory word still belongs to the first request.
      if(!/\b(?:(?:can|could|would|will)\s+you|your\s+(?:task|job|responsibility|assignment)|you\s+(?:have\s+to|need\s+to|must|should)|please\s+\w+|(?:I|we)\s+(?:will|shall)|I(?:'|’)ll|(?:will|shall)\s+\w+)\b/i.test(preceding))continue;
      parts.push(text.slice(start,match.index));start=next;
    }
    parts.push(text.slice(start));return parts;
  };
  let cursor=0;
  return raw.split(separator).flatMap(splitClauses).flatMap(value=>{
    const text=value.trim();if(!text)return [];
    const offset=raw.indexOf(text,cursor);cursor=offset+text.length;
    const segment=segments.find(item=>offset<item.offset+item.text.length&&offset+text.length>item.offset);
    return [{text,startTime:segment?.startTime,confidence:segment?.confidence}];
  });
}

// Workspace vocabulary corrections are proposed from the known product/module terminology;
// the unchanged speech is retained as evidence and every proposed correction is flagged.
function vocabulary(text){
  const corrections=[];
  const aliases=[[/\bproject\s+(?:and if|drift|and drift)\s+detective(?:\s+part)?\b/gi,'Project Drift Detector'],[/\bproject drift detector(?: part)?\b/gi,'Project Drift Detector'],[/\bversion controller\b/gi,'version-controlled'],[/\batlation\b|\batlassian\b/gi,'Atlassian'],[/\bteam\s*workraft\b|\bteam\s*work\s*graph\b/gi,'Teamwork Graph']];
  let corrected=text;
  for(const [pattern,term] of aliases)corrected=corrected.replace(pattern,original=>{if(original.toLowerCase()!==term.toLowerCase())corrections.push(`uncertain vocabulary correction: ${original} → ${term}`);return term;});
  return {text:corrected,flags:corrections};
}
const productsIn=text=>[...new Set((text.match(/\b(?:Jira|Loom|Teamwork Graph|Confluence|Bitbucket)\b/gi)||[]).map(value=>({jira:'Jira',loom:'Loom','teamwork graph':'Teamwork Graph',confluence:'Confluence',bitbucket:'Bitbucket'}[value.toLowerCase()])))];
const integrationTitle=products=>`${products.join(' and ')} integration`;
function actionPhrase(verb,object){
  let cleaned=object.replace(/\s+so that\b[\s\S]*$/i,'').replace(/\s*,?\s+(?:please|as well)[.!?]*$/i,'').trim();
  if(/^ensure$|^make sure$/i.test(verb)){
    cleaned=cleaned.replace(/^(?:that\s+)?(?:we|you|the team)\s+(?:have\s+)?(?:an?\s+)?/i,'');
    if(/^established\s+/i.test(cleaned)){verb='establish';cleaned=cleaned.replace(/^established\s+/i,'');}
    else{const nested=new RegExp(`^(${verbPattern})\\s+(.+)$`,'iu').exec(cleaned);if(nested){verb=nested[1].toLowerCase();cleaned=nested[2];}}
  }
  const corrected=vocabulary(cleaned);cleaned=corrected.text;
  const completion=/^(?:the\s+)?(.+?)\s+(?:has|have)\s+been\s+(?:properly\s+)?(?:done|completed|finished)[.!?]*$/i.exec(cleaned);
  if((verb==='make sure'||verb==='ensure')&&completion)return {verb:'ensure',object:cleaned,title:`Ensure ${completion[1]} ${/\bslides\b|\bfiles\b|\bdocuments\b/i.test(completion[1])?'are':'is'} complete`,flags:corrected.flags};
  const integrated=/^(?:whether|if)\s+(?:the\s+)?(.+?)\s+(?:has|have)\s+been\s+(?:properly\s+)?integrated[.!?]*$/i.exec(cleaned);
  if(['check','verify','validate','make sure','ensure'].includes(verb)&&integrated)return {verb:'verify',object:cleaned,title:`Verify ${integrated[1]} integration`,flags:corrected.flags};
  if(/\bProject Drift Detector\b/i.test(cleaned)&&['work on','implement','build','complete','finish'].includes(verb))return {verb,object:cleaned,title:'Project Drift Detector implementation',flags:corrected.flags};
  if(/\bversion-controlled\s+(?:project\s+)?baseline\b/i.test(cleaned)&&['establish','create','set up','ensure'].includes(verb))return {verb,object:cleaned,title:'Establish version-controlled project baseline',flags:corrected.flags};
  const products=productsIn(cleaned);
  if(products.length&&['use','integrate','add','configure','implement','ensure','handle','work on','complete','take responsibility for'].includes(verb))return {verb,object:cleaned,title:integrationTitle(products),products,flags:corrected.flags};
  return {verb,object:cleaned,flags:corrected.flags};
}

function taskTitle(verb,object){
  const phrase=object.trim().replace(/[.!?]+$/,'').trim();
  const cleaned=phrase.replace(/^(?:the|a|an|your|our)\s+/i,'');
  if(!cleaned)return '';
  const suffix={test:'testing',review:'review',implement:'implementation',investigate:'investigation',analyze:'analysis',analyse:'analysis',validate:'validation',verify:'verification'};
  if(['complete','finish'].includes(verb.toLowerCase()))return cleaned;
  if(['test','implement','investigate','analyze','analyse','validate','verify'].includes(verb.toLowerCase()))return `${cleaned} ${suffix[verb.toLowerCase()]}`;
  if(['review','check'].includes(verb.toLowerCase()))return `${verb.toLowerCase()} ${phrase}`;
  return `${verb.toLowerCase()} ${phrase}`;
}

function makeTask(meeting,context,excerpt,startTime,transcriptionConfidence,verb,object,assigneeName,baseConfidence,index,metadata={}){
  const deadline=parseDeadline(object,meeting,context);
  const cleanedObject=deadline.text.replace(/[,;]\s*$/,'').trim();
  const title=metadata.title||taskTitle(verb,cleanedObject);
  if(!title)return null;
  const resolved=identityMatch(assigneeName,meeting,context);
  const member=resolved.member;
  let assigneeId=member?.accountId||metadata.assigneeId||null;
  if(context.members&&assigneeId&&!context.members.some(item=>item.accountId===assigneeId&&item.active!==false&&(!meeting.projectId||!item.projectIds||item.projectIds.includes(meeting.projectId))))assigneeId=null;
  const projectId=metadata.projectId||meeting.projectId||null;
  const flags=[...resolved.flags,...(metadata.flags||[])];
  if(!assigneeId)flags.push('ambiguous ownership');
  if(!projectId)flags.push('missing project');
  if(deadline.ambiguous)flags.push('ambiguous deadline');
  if(!metadata.priority&&metadata.priorityText)flags.push('ambiguous priority');
  const speechConfidence=Number.isFinite(transcriptionConfidence)?Math.max(0,Math.min(1,transcriptionConfidence)):1;
  const ownerConfidence=assigneeName&&!member?.accountId ? .7 : resolved.flags.length?.85:1;
  const confidence=Math.max(0,Math.min(1,baseConfidence*speechConfidence*(deadline.ambiguous ? .65 : 1)*ownerConfidence));
  if(speechConfidence<.65)flags.push('low transcription confidence');
  const confirmationStatus=flags.some(flag=>['ambiguous ownership','missing project','ambiguous deadline','low transcription confidence','ambiguous priority'].includes(flag))||confidence<.7?'clarification':'pending';
  const priority=metadata.priority||(/\b(?:critical|highest priority)\b/i.test(excerpt)?'critical':/\b(?:high priority|urgent)\b/i.test(excerpt)?'high':/\bmedium priority\b/i.test(excerpt)?'medium':/\blow priority\b/i.test(excerpt)?'low':null);
  const taskDueDate=metadata.dueDate||deadline.date;
  const history={meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,date:meeting.date,text:excerpt,sourceExcerpt:excerpt,instructionType:'commitment',assigneeId,assigneeName:resolved.name||undefined,dueDate:taskDueDate,priority,confidence,...(Number.isFinite(startTime)?{timestampMs:startTime}:{})};
  return {commitmentId:`${meeting.meetingId}:${index+1}`,projectId,jiraIssueKey:metadata.jiraIssueKey||null,assigneeId,assigneeName:resolved.name||undefined,title,description:excerpt,sourceExcerpt:excerpt,confidence,originEmployeeId:metadata.originEmployeeId||context.originEmployeeId||null,timestampMs:Number.isFinite(startTime)?startTime:undefined,dueDate:taskDueDate,priority,status:'open',meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,createdAt:meeting.date,updatedAt:meeting.date,confirmationStatus,conflictFlags:flags,history:[history]};
}

function explicitTask(meeting,context,statement,index){
  const line=statement.text;
  const action=/^\s*(?:[-*]\s*)?(?:action(?: item)?|task|commitment)\s*:\s*(.+)$/i.exec(line);
  if(!action)return null;
  const [rawTitle,...metadata]=action[1].split('|').map(value=>value.trim());
  if(!rawTitle)return null;
  const fields=Object.fromEntries(metadata.map(value=>{const [key,...rest]=value.split(':');return [normalize(key),rest.join(':').trim()];}));
  let assigneeId=fields.assignee||null,assigneeName=null;
  if(assigneeId){
    const member=resolveMember(assigneeId,meeting,context);
    if(member){assigneeId=member.accountId;assigneeName=member.name;}
    else if(context.members){assigneeName=assigneeId;assigneeId=null;}
  }
  const due=parseDeadline(fields.due||'',meeting,context);
  const dueDate=fields.due?due.date:null;
  const priority=priorities.includes(fields.priority?.toLowerCase())?fields.priority.toLowerCase():null;
  const confidence=statement.confidence??.94;
  const task=makeTask(meeting,context,line,statement.startTime,confidence,'',`${rawTitle}${fields.due?` due ${fields.due}`:''}`,assigneeName,confidence,index,{title:rawTitle,assigneeId,dueDate,priority,priorityText:fields.priority,projectId:fields.project||null,jiraIssueKey:/^[A-Z][A-Z0-9]+-\d+$/.test(fields.jira||'')?fields.jira:null});
  if(task&&fields.due&&!dueDate&&!task.conflictFlags.includes('ambiguous deadline')){task.conflictFlags.push('ambiguous deadline');task.confirmationStatus='clarification';}
  if(task&&fields.instructions)task.description=fields.instructions;
  return task;
}

function revisionFor(statement,meeting,context,tasks,index){
  const text=statement.analysisText||statement.text;
  const match=new RegExp(`^\\s*(?:(?:Actually|Also)\\s*,?\\s*)?${namePattern}\\s*,?\\s*(?:(?:please|let's)\\s+)?(?:move|push|change|extend)\\s+(?:your|the)\\s+(.+?\\s+)?deadline\\s+(?:from\\s+(.+?)\\s+)?(?:to|until)\\s+(.+?)\\s*[.!?]*$`,'iu').exec(text);
  if(!match)return false;
  const member=resolveMember(match[1].trim(),meeting,context);
  if(!member)return true;
  const isCurrentWork=task=>task.assigneeId===member.accountId&&task.confirmationStatus!=='rejected'&&task.status!=='completed'&&(!meeting.projectId||task.projectId===meeting.projectId);
  let owned=[...tasks.filter(task=>task.meetingId===meeting.meetingId&&isCurrentWork(task)),...(context.priorCommitments||[]).filter(isCurrentWork)].filter((task,i,all)=>all.findIndex(item=>item.commitmentId===task.commitmentId)===i);
  if(match[2]){const topic=normalize(match[2]);const narrowed=owned.filter(task=>normalize(task.title).includes(topic)||topic.includes(normalize(task.title)));if(narrowed.length)owned=narrowed;}
  const due=parseDeadline(match[4].replace(/\s+because\b[\s\S]*$/i,''),meeting,context);
  if(owned.length===1&&due.date){
    const task=owned[0],previousDueDate=task.dueDate;
    const revision={meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,date:meeting.date,text:statement.text,sourceExcerpt:statement.text,instructionType:'deadline-revision',assigneeId:task.assigneeId,assigneeName:task.assigneeName,dueDate:due.date,previousDueDate,priority:task.priority,confidence:statement.confidence??.9,...(Number.isFinite(statement.startTime)?{timestampMs:statement.startTime}:{})};
    if(task.meetingId===meeting.meetingId){task.dueDate=due.date;task.updatedAt=meeting.date;task.history.push(revision);}
    else tasks.push({...task,meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,updatedAt:meeting.date,dueDate:due.date,confirmationStatus:'pending',conflictFlags:[...new Set([...task.conflictFlags,'revised deadline'])],history:[revision],commitmentId:task.commitmentId||`${meeting.meetingId}:${index+1}`});
    return true;
  }
  for(const task of owned){task.conflictFlags=[...new Set([...task.conflictFlags,'ambiguous deadline revision'])];task.confirmationStatus='clarification';}
  return true;
}

// Process requests, responses and transfers as a conversation, preserving the original speech.
export function extract(meeting,context={}) {
  if (!meeting.meetingId || !meeting.sourceReference || typeof meeting.date!=='string' || !validDate(meeting.date.slice(0, 10))) throw new Error('Meeting ID, source and date are required.');
  const output=[],componentGroups=new Map();
  let addressee=null,activeSpeaker=null,lastTasks=[],accepting=[];
  const requestPattern=new RegExp(`^(?:(?:can|could|would|will)\\s+you\\s+|please\\s+|your\\s+(?:task|job|responsibility|assignment)\\s+(?:is|will be)\\s+to\\s+|you\\s+(?:also\\s+)?(?:have\\s+to|need\\s+to|must|should)\\s+|I\\s+(?:need|want)\\s+you\\s+to\\s+)(?:also\\s+)?(?:please\\s+)?(make sure|${verbPattern})\\s+(.+)$`,'iu');
  const bareAction=new RegExp(`^(${verbPattern})\\s+(.+)$`,'iu');
  const promisePattern=new RegExp(`^(?:I\\s+(?:will|shall)|I(?:’|')ll|I\\s+am\\s+going\\s+to)\\s+(${verbPattern})\\s+(.+)$`,'iu');
  function add(statement,index,verb,object,owner,confidence,part=0){
    const independent=/\s+and\s+(establish|implement|build|create|develop|test|prepare|send|review)\s+(.+)$/i.exec(object);
    if(independent&&independent.index>0){
      const first=add(statement,index,verb,object.slice(0,independent.index),owner,confidence,part);
      const second=add(statement,index,independent[1],independent[2],owner,confidence,part+1);
      if(first&&second){lastTasks=[first,second];accepting=[first,second];}return second||first;
    }
    if(/^(?:both|them|all of (?:that|those))[.!?]*$/i.test(object.trim())&&accepting.length){for(const task of accepting)appendHistory(task,statement,'acceptance');accepting=[];return null;}
    const reference=object.trim().replace(/[.!?]+$/,'');
    if(/^(?:it|that|this|that part|this part|that task|this task|the task)$/i.test(reference)){
      const target=accepting.length===1?accepting[0]:lastTasks.length===1?lastTasks[0]:null;
      if(!target)return null;
      const recipient=identityMatch(owner,meeting,context);
      if(recipient.member&&target.assigneeId!==recipient.member.accountId){
        const from={previousAssigneeId:target.assigneeId,previousAssigneeName:target.assigneeName};
        target.assigneeId=recipient.member.accountId;target.assigneeName=recipient.name;
        target.conflictFlags=[...new Set([...target.conflictFlags.filter(flag=>flag!=='ambiguous ownership'),...recipient.flags])];
        target.confirmationStatus='pending';appendHistory(target,statement,'delegation',from);
      }else appendHistory(target,statement,'acceptance');
      lastTasks=[target];accepting=[target];return target;
    }
    const phrase=actionPhrase(verb.toLowerCase().replace(/\s+/g,' '),object);
    const task=makeTask(meeting,context,statement.text,statement.startTime,statement.confidence,phrase.verb,phrase.object,owner,confidence,index,{title:phrase.title,flags:phrase.flags});
    if(task){
      if(part)task.commitmentId=`${task.commitmentId}:part-${part}`;
      const same=output.find(other=>normalize(other.title)===normalize(task.title)&&other.assigneeId===task.assigneeId&&normalizeName(other.assigneeName)===normalizeName(task.assigneeName));
      if(same){appendHistory(same,statement,'acceptance');if(!same.dueDate&&task.dueDate)same.dueDate=task.dueDate;lastTasks=[same];accepting=[same];return same;}
      output.push(task);lastTasks=[task];accepting=accepting.length&&accepting.every(previous=>previous.assigneeId===task.assigneeId&&normalizeName(previous.assigneeName)===normalizeName(task.assigneeName))?[...accepting,task]:[task];if(phrase.products?.length)componentGroups.set(task.commitmentId,phrase.products);
    }
    return task;
  }
  function appendHistory(task,statement,type,extra={}){
    task.history.push({meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,date:meeting.date,text:statement.text,sourceExcerpt:statement.text,instructionType:type,assigneeId:task.assigneeId,assigneeName:task.assigneeName,dueDate:task.dueDate,priority:task.priority,confidence:statement.confidence??.85,...(Number.isFinite(statement.startTime)?{timestampMs:statement.startTime}:{}),...extra});
  }
  function transfer(statement,index,object,recipient){
    const clean=vocabulary(object).text.replace(/^(?:the|this|that)\s+/i,'').replace(/\s+(?:part|task|responsibility)$/i,'').trim();
    const product=productsIn(clean);
    let candidates=output.filter(task=>product.length?product.every(name=>componentGroups.get(task.commitmentId)?.includes(name)):normalize(task.title).includes(normalize(clean))||normalize(task.description).includes(normalize(clean)));
    if(/^(?:it|that|this|that task|this task)$/i.test(clean))candidates=lastTasks;
    if(candidates.length!==1){for(const task of candidates){task.conflictFlags=[...new Set([...task.conflictFlags,'ambiguous delegation'])];task.confirmationStatus='clarification';}return;}
    const original=candidates[0],owner=identityMatch(recipient,meeting,context);
    const previousAssigneeId=original.assigneeId,previousAssigneeName=original.assigneeName;
    let delegated=original;
    const group=componentGroups.get(original.commitmentId);
    if(group&&product.length&&product.length<group.length){
      const remaining=group.filter(name=>!product.includes(name));
      original.title=integrationTitle(remaining);componentGroups.set(original.commitmentId,remaining);
      delegated={...original,commitmentId:`${meeting.meetingId}:${index+1}:delegated`,title:integrationTitle(product),history:[...original.history],conflictFlags:[...original.conflictFlags]};
      output.push(delegated);componentGroups.set(delegated.commitmentId,product);
    }
    delegated.assigneeId=owner.member?.accountId||null;delegated.assigneeName=owner.name||recipient;
    delegated.conflictFlags=[...new Set([...delegated.conflictFlags.filter(flag=>flag!=='ambiguous ownership'&&!flag.startsWith('uncertain participant match')),...owner.flags,...(!delegated.assigneeId?['ambiguous ownership']:[])])];
    delegated.confirmationStatus=delegated.assigneeId?'pending':'clarification';
    appendHistory(delegated,statement,'delegation',{previousAssigneeId,previousAssigneeName});
    lastTasks=[delegated];accepting=[delegated];
  }
  for(const [index,statement] of statements(meeting).entries()){
    const original=statement.text;
    let spoken=original.replace(/\s+/g,' ').trim();
    const labelled=/^([^:]{1,60}):\s*(.+)$/u.exec(spoken);
    if(labelled&&!/^(?:action(?: item)?|task|commitment|decision|summary)$/i.test(labelled[1])){activeSpeaker=labelled[1].trim();spoken=labelled[2];}
    let text=spoken.replace(/^(?:(?:okay|ok|yeah|yes|sure|well|alright|actually|also|in addition|then)\s*,\s*)+/i,'');
    const structured=explicitTask(meeting,context,statement,index);
    if(structured){output.push(structured);lastTasks=[structured];accepting=[structured];continue;}
    if(revisionFor({...statement,analysisText:text},meeting,context,output,index))continue;
    // A transfer changes a previous assignment, rather than creating the same responsibility twice.
    const delegation=/\b(?:delegate|reassign|transfer|hand over|hand off|pass|give)\s+(.+?)\s+to\s+([\p{L}][\p{L}\p{M}.'’ -]{0,59}?)(?:,\s*please)?[.!?]*$/iu.exec(text);
    if(delegation){transfer(statement,index,delegation[1],delegation[2].trim().replace(/\s+instead$/i,''));continue;}
    const check=/\b(?:is (?:that|this) (?:fine|okay|ok) with you|are you (?:okay|ok) with (?:that|this))\s*,?\s*([\p{L}][\p{L}\p{M}.'’ -]*?)[.!?]*$/iu.exec(text);
    if(check){const owner=identityMatch(check[1],meeting,context);const matched=output.filter(task=>owner.member?task.assigneeId===owner.member.accountId:normalizeName(task.assigneeName)===normalizeName(owner.name));accepting=matched.slice(-1);continue;}
    if(/\b(?:maybe|perhaps|probably|someday|sometime|might|should probably|could possibly|not sure|not committed|won't|will not|shall not)\b/i.test(text))continue;
    const speaker=/^([^:]{1,60}):\s*(.+)$/u.exec(text);
    if(speaker){text=speaker[2];const promise=promisePattern.exec(text);if(promise){add(statement,index,promise[1],promise[2],speaker[1].trim(),.9);continue;}}
    const addressed=new RegExp(`^${namePattern},\\s*(.+)$`,'iu').exec(text);
    if(addressed){const request=requestPattern.exec(addressed[2])||bareAction.exec(addressed[2]);if(request){addressee=addressed[1].trim();add(statement,index,request[1],request[2],addressee,.94);continue;}}
    const direct=requestPattern.exec(text);
    if(direct){add(statement,index,direct[1],direct[2],addressee,.87);continue;}
    const named=new RegExp(`^(?:we\\s+(?:agreed|decided)\\s+(?:that\\s+)?)?${namePattern}\\s+(?:will|shall|would)\\s+(${verbPattern})\\s+(.+)$`,'iu').exec(text);
    if(named){addressee=named[1].trim();add(statement,index,named[2],named[3],addressee,.9);continue;}
    if(/^(?:yeah|yes|sure|okay|ok|absolutely|agreed|i (?:will|can)|i(?:’|')ll)\b/i.test(spoken)&&/\b(?:get on (?:that|it)|take (?:that|it) on|do (?:that|it)|sure|agreed|yes|yeah|okay|ok)\b/i.test(spoken)&&!promisePattern.test(text)){
      for(const task of accepting)appendHistory(task,statement,'acceptance');
      accepting=[];continue;
    }
    const self=promisePattern.exec(text);
    if(self){add(statement,index,self[1],self[2],speaker?speaker[1].trim():activeSpeaker,.76);continue;}
    const agreed=/^we\s+(?:agreed|decided)\s+to\s+(.+)$/i.exec(text);
    if(agreed){const action=bareAction.exec(agreed[1]);if(action)add(statement,index,action[1],action[2],null,.78);}
  }
  return output;
}

export function reconcile(current, incoming) {
  const result = current.map(task => ({...task, history:[...task.history], conflictFlags:[...task.conflictFlags]}));
  for (const next of [...incoming].sort((a,b) => a.updatedAt.localeCompare(b.updatedAt))) {
    const previous = result.find(task => task.commitmentId === next.commitmentId || identity(task) === identity(next) || (task.projectId && task.projectId === next.projectId && normalize(task.title) === normalize(next.title)));
    if (!previous) { result.push(next); continue; }
    const novel = next.history.filter(item => !previous.history.some(old => old.meetingId === item.meetingId && old.text === item.text));
    if (!novel.length) continue;
    const flags = new Set([...previous.conflictFlags, ...next.conflictFlags]);
    const explicitRevision=novel.some(item=>item.instructionType==='deadline-revision');
    const delegated=novel.some(item=>item.instructionType==='delegation');
    for (const [key, flag] of [['assigneeId','conflicting ownership'],['dueDate','revised deadline'],['priority','changed priority'],['description','changed instructions'],['jiraIssueKey','conflicting Jira mapping']]) {
      if (previous[key] && next[key] && previous[key] !== next[key]) {
        if(key==='dueDate'&&explicitRevision)previous.dueDate=next.dueDate;
        if(key==='assigneeId'&&delegated){previous.assigneeId=next.assigneeId;previous.assigneeName=next.assigneeName;flags.delete('conflicting ownership');}else flags.add(flag);
      }
      if (!previous[key] && next[key]) previous[key] = next[key];
    }
    previous.history.push(...novel);
    previous.history.sort((a,b) => a.date.localeCompare(b.date));
    previous.updatedAt = [previous.updatedAt, next.updatedAt].sort().at(-1);
    previous.conflictFlags = [...flags];
    if (flags.size||delegated) previous.confirmationStatus = 'pending';
  }
  return result;
}

// Re-analysis replaces only pending, unsynchronized candidates originating solely in that meeting.
export function reconcileMeeting(current,incoming,meetingId){
  const retained=current.filter(task=>task.meetingId!==meetingId||['confirmed','rejected'].includes(task.confirmationStatus)||task.status==='completed'||task.jiraIssueKey||task.history.some(entry=>entry.meetingId!==meetingId));
  return reconcile(retained,incoming);
}

export function confirm(task, details, now = new Date().toISOString()) {
  if (!details.assigneeId?.trim() || !details.projectId?.trim() || (details.dueDate !== null && !validDate(details.dueDate)) || (details.priority !== null && !priorities.includes(details.priority))) throw new Error('Review the owner, project, date and priority.');
  return {...task, assigneeId:details.assigneeId, projectId:details.projectId, dueDate:details.dueDate, priority:details.priority, confirmationStatus:'confirmed', conflictFlags:[], updatedAt:now};
}
export function complete(task, now = new Date().toISOString()) {
  if (task.confirmationStatus !== 'confirmed' || task.conflictFlags.length) throw new Error('Confirm the commitment before completing it.');
  return {...task, status:'completed', updatedAt:now};
}
export function personalTasks(tasks, accountId, today) {
  return tasks.filter(task => task.assigneeId === accountId && task.confirmationStatus !== 'rejected').sort((a,b) => Number(a.status === 'completed') - Number(b.status === 'completed') || Number(!(a.dueDate && a.dueDate < today)) - Number(!(b.dueDate && b.dueDate < today)) || (priorities.indexOf(a.priority ?? 'low') - priorities.indexOf(b.priority ?? 'low')) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
}
export function reminders(tasks, today, seen = new Set()) {
  const end = new Date(`${today}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 7);
  return tasks.filter(task => task.status !== 'completed' && task.confirmationStatus !== 'rejected').flatMap(task => {
    const items = [];
    if (task.conflictFlags.length) items.push({kind:'conflict', detail:task.conflictFlags.join(', '), revision:`${task.updatedAt}:${task.history.length}`});
    if (task.dueDate && task.dueDate <= end.toISOString().slice(0, 10)) items.push({kind:task.dueDate < today ? 'overdue' : 'deadline', detail:`Due ${task.dueDate}`, revision:task.dueDate});
    if (task.confirmationStatus === 'pending' || task.confirmationStatus === 'clarification') items.push({kind:'confirmation', detail:task.confirmationStatus === 'clarification'?'Clarification requested':'Awaiting your confirmation', revision:task.updatedAt});
    return items.map(item => ({id:JSON.stringify([task.commitmentId,item.kind,item.revision]), commitmentId:task.commitmentId, title:task.title, detail:item.detail, kind:item.kind, priority:task.priority||null}));
  }).filter(item => !seen.has(item.id));
}

// Adapter must atomically resolve the commitment ID/mapping across concurrent requests.
export async function syncJira(task, adapter) {
  if (task.confirmationStatus !== 'confirmed' || task.conflictFlags.length) throw new Error('Confirm and resolve conflicts before Jira synchronization.');
  const matches = [...new Set(await adapter.find(task))];
  if (matches.length > 1 || (task.jiraIssueKey && matches.some(key => key !== task.jiraIssueKey))) throw new Error('Multiple Jira matches. Resolve the Jira mapping before synchronizing.');
  const jiraIssueKey = await adapter.upsert(task, task.jiraIssueKey ?? matches[0] ?? null);
  return {...task, jiraIssueKey};
}
