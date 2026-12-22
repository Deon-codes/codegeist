/* eslint-disable @typescript-eslint/no-explicit-any */
// Copied from modules/personal-execution/backend.js (visibleSharedTasks, mergeSharedTasks): that file
// loads Node servers and files, so it cannot be bundled into Forge. Keep both in step.
const fail = (message: string, status = 400, code?: string) => Object.assign(new Error(message), { status, code });
const identityName = (value: unknown) => String(value || '').normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function visibleSharedTasks(tasks: any[], accountId: string, employeeName: string, members?: any[]) {
  const named = members?.filter((m) => identityName(m.name) === identityName(employeeName)) ?? [];
  const uniquelyNamed = members ? named.length === 1 && named[0].accountId === accountId : true;
  return tasks.filter((t) => t.assigneeId === accountId || t.originEmployeeId === accountId
    || (!t.assigneeId && t.confirmationStatus === 'clarification' && employeeName && uniquelyNamed && identityName(t.assigneeName) === identityName(employeeName)));
}

export function mergeSharedTasks(existing: any[], incoming: any[], accountId: string, employeeName: string) {
  const merged = existing.map((t) => ({ ...t }));
  for (const input of incoming) {
    const index = merged.findIndex((c) => c.commitmentId === input.commitmentId);
    if (index < 0) {
      if (input.originEmployeeId !== accountId && !(!input.originEmployeeId && input.assigneeId === accountId)) continue;
      if (input.confirmationStatus === 'confirmed' && input.assigneeId !== accountId) throw fail('Only the assigned employee may confirm a commitment.', 403);
      merged.push({ ...input, originEmployeeId: accountId });
      continue;
    }
    const current = merged[index];
    const verifiedClaim = current.assigneeId === null && input.assigneeId === accountId && input.confirmationStatus === 'confirmed' && employeeName
      && identityName(current.assigneeName) === identityName(employeeName) && identityName(input.assigneeName) === identityName(employeeName);
    if (current.originEmployeeId !== accountId && current.assigneeId !== accountId && !verifiedClaim) throw fail('Only the meeting owner or named employee may update this commitment.', 403);
    if (current.assigneeId !== accountId && !verifiedClaim && input.confirmationStatus === 'confirmed') {
      if (current.confirmationStatus === 'confirmed') continue;
      throw fail('Only the assigned employee may confirm a commitment.', 403);
    }
    if (current.assigneeId !== accountId && ['confirmed', 'rejected'].includes(current.confirmationStatus)) continue;
    if (current.originEmployeeId !== accountId && input.assigneeId !== current.assigneeId && !verifiedClaim) throw fail('An employee cannot change the assigned employee of a received commitment.', 403);
    if (current.assigneeId !== accountId && !verifiedClaim && input.assigneeId !== null && ['rejected', 'completed'].includes(input.confirmationStatus)) throw fail('Only the assigned employee may reject or complete a commitment.', 403);
    if (current.assigneeId !== accountId && !verifiedClaim && input.status === 'completed') throw fail('Only the assigned employee may complete a commitment.', 403);
    merged[index] = { ...input, originEmployeeId: current.originEmployeeId || accountId };
  }
  return merged;
}
export { fail };
