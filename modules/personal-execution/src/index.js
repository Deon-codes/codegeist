const priorities = ['critical', 'high', 'medium', 'low'];
const normalize = value => value.trim().toLowerCase().replace(/\s+/g, ' ');
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const identity = task => task.jiraIssueKey ? `jira:${task.jiraIssueKey}` : `${task.projectId ?? ''}:${normalize(task.title)}`;

// Conservative fallback format: explicit action lines with optional structured metadata.
export function extract(meeting) {
  if (!meeting.meetingId || !meeting.sourceReference || !validDate(meeting.date.slice(0, 10))) throw new Error('Meeting ID, source and date are required.');
  return meeting.transcript.split(/\r?\n/).flatMap((line, index) => {
    const action = /^\s*(?:[-*]\s*)?(?:action(?: item)?|task|commitment)\s*:\s*(.+)$/i.exec(line);
    // A speaker's explicit promise is evidence of work, but a name alone is not an Atlassian account ID.
    const promise = !action && /^\s*(?:[-*]\s*)?([^:]{1,80}):\s*I\s+(?:will|shall)\s+(?!not\b)(.+?)[.!]?\s*$/i.exec(line);
    if (promise) {
      const text = promise[2];
      const deadline = /\s+by\s+(\d{4}-\d{2}-\d{2})\s*$/i.exec(text);
      const title = deadline ? text.slice(0,deadline.index).trim() : text.trim();
      const dueDate = deadline && validDate(deadline[1]) ? deadline[1] : null;
      const flags = ['ambiguous ownership', ...(deadline&&!dueDate?['ambiguous deadline']:[]), ...(!meeting.projectId?['missing project']:[])];
      return [{commitmentId:`${meeting.meetingId}:${index+1}`,projectId:meeting.projectId,jiraIssueKey:null,assigneeId:null,title,description:line.trim(),dueDate,priority:null,status:'open',meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,createdAt:meeting.date,updatedAt:meeting.date,confirmationStatus:'pending',conflictFlags:flags,history:[{meetingId:meeting.meetingId,sourceReference:meeting.sourceReference,date:meeting.date,text:line.trim(),assigneeId:null,dueDate,priority:null}]}];
    }
    if (!action) return [];
    const [title, ...metadata] = action[1].split('|').map(value => value.trim());
    if (!title) return [];
    const fields = Object.fromEntries(metadata.map(value => { const [key, ...rest] = value.split(':'); return [normalize(key), rest.join(':').trim()]; }));
    const assigneeId = fields.assignee || null;
    const dueDate = validDate(fields.due ?? '') ? fields.due : null;
    const priority = priorities.includes(fields.priority?.toLowerCase()) ? fields.priority.toLowerCase() : null;
    const jiraIssueKey = /^[A-Z][A-Z0-9]+-\d+$/.test(fields.jira ?? '') ? fields.jira : null;
    const projectId = fields.project || meeting.projectId || null;
    const sourceReference = meeting.sourceReference;
    const flags = [...(!assigneeId ? ['ambiguous ownership'] : []), ...(!dueDate && fields.due ? ['ambiguous deadline'] : []), ...(!priority && fields.priority ? ['ambiguous priority'] : []), ...(!projectId ? ['missing project'] : [])];
    return [{commitmentId: `${meeting.meetingId}:${index + 1}`, projectId, jiraIssueKey, assigneeId, title, description: fields.instructions || title, dueDate, priority, status:'open', meetingId:meeting.meetingId, sourceReference, createdAt:meeting.date, updatedAt:meeting.date, confirmationStatus:'pending', conflictFlags:flags, history:[{meetingId:meeting.meetingId, sourceReference, date:meeting.date, text:line.trim(), assigneeId, dueDate, priority}]}];
  });
}

export function reconcile(current, incoming) {
  const result = current.map(task => ({...task, history:[...task.history], conflictFlags:[...task.conflictFlags]}));
  for (const next of [...incoming].sort((a,b) => a.updatedAt.localeCompare(b.updatedAt))) {
    const previous = result.find(task => task.commitmentId === next.commitmentId || identity(task) === identity(next) || (task.projectId && task.projectId === next.projectId && normalize(task.title) === normalize(next.title)));
    if (!previous) { result.push(next); continue; }
    const novel = next.history.filter(item => !previous.history.some(old => old.meetingId === item.meetingId && old.text === item.text));
    if (!novel.length) continue;
    const flags = new Set([...previous.conflictFlags, ...next.conflictFlags]);
    for (const [key, flag] of [['assigneeId','conflicting ownership'],['dueDate','revised deadline'],['priority','changed priority'],['description','changed instructions'],['jiraIssueKey','conflicting Jira mapping']]) {
      if (previous[key] && next[key] && previous[key] !== next[key]) flags.add(flag);
      if (!previous[key] && next[key]) previous[key] = next[key];
    }
    previous.history.push(...novel);
    previous.history.sort((a,b) => a.date.localeCompare(b.date));
    previous.updatedAt = [previous.updatedAt, next.updatedAt].sort().at(-1);
    previous.conflictFlags = [...flags];
    if (flags.size) previous.confirmationStatus = 'pending';
  }
  return result;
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
    return items.map(item => ({id:JSON.stringify([task.commitmentId,item.kind,item.revision]), commitmentId:task.commitmentId, title:task.title, detail:item.detail, kind:item.kind}));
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
