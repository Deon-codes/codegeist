import type { EvidenceItem } from '../../../modules/project-drift/src/index';
import type { Meeting } from '../../../modules/personal-execution/src/index';
import { failed, type Http } from './http';
import type { JiraSearch } from './ports';

/** Flattens Jira's rich-text (ADF) into plain text. */
export function adfText(node: unknown): string {
  if (!node || typeof node !== 'object') return typeof node === 'string' ? node : '';
  const n = node as { text?: string; content?: unknown[] };
  const own = typeof n.text === 'string' ? n.text : '';
  return [own, ...(n.content ?? []).map(adfText)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

export const stripHtml = (html: string) =>
  html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

/** Jira work items as drift evidence. Recorded time is when the item was created. */
export async function jiraEvidence(search: JiraSearch, siteUrl: string, projectKey: string, retrievedAt: string): Promise<EvidenceItem[]> {
  const issues = (await search.searchIssues(
    `project = "${projectKey.replace(/"/g, '')}" ORDER BY created ASC`, ['summary', 'status', 'description', 'created', 'assignee'], false,
  )) as unknown as { key: string; fields: { summary?: string; status?: { name: string }; description?: unknown; created?: string; assignee?: { displayName: string } | null } }[];
  return issues.map((i) => ({
    id: `jira:${i.key}`, projectId: projectKey, source: 'jira' as const, sourceId: i.key,
    title: `${i.key} ${i.fields.summary ?? ''}`.trim(),
    text: [i.fields.summary ?? '', adfText(i.fields.description)].filter(Boolean).join('. '),
    url: `${siteUrl.replace(/\/$/, '')}/browse/${encodeURIComponent(i.key)}`,
    recordedAt: i.fields.created ?? retrievedAt, retrievedAt, isMock: false,
    metadata: { status: i.fields.status?.name, ...(i.fields.assignee ? { author: i.fields.assignee.displayName } : {}) },
  }));
}

/** Confluence pages in a space as drift evidence. The requirements page itself is excluded. */
export async function confluenceEvidence(http: Http, siteUrl: string, projectKey: string, spaceKey: string, retrievedAt: string, excludePageId?: string): Promise<EvidenceItem[]> {
  const space = await http.confluence('GET', `/wiki/api/v2/spaces?keys=${encodeURIComponent(spaceKey)}`);
  if (!space.ok) throw failed('Confluence space lookup', space);
  const id = space.body?.results?.[0]?.id as string | undefined;
  if (!id) return [];
  const pages = await http.confluence('GET', `/wiki/api/v2/spaces/${encodeURIComponent(id)}/pages?body-format=storage&limit=50`);
  if (!pages.ok) throw failed('Confluence page list', pages);
  return ((pages.body?.results ?? []) as { id: string; title: string; createdAt?: string; body?: { storage?: { value?: string } }; _links?: { webui?: string } }[])
    .filter((p) => p.id !== excludePageId)
    .map((p) => ({
      id: `confluence:${p.id}`, projectId: projectKey, source: 'confluence' as const, sourceId: p.id, title: p.title,
      text: `${p.title}. ${stripHtml(p.body?.storage?.value ?? '')}`,
      url: `${siteUrl.replace(/\/$/, '')}/wiki${p._links?.webui ?? ''}`,
      recordedAt: p.createdAt ?? retrievedAt, retrievedAt, isMock: false,
    }));
}

/** Meetings Member 1 captured. These are the decisions that may change what was promised. */
export function meetingEvidence(meetings: Meeting[], siteUrl: string, projectKey: string, retrievedAt: string): EvidenceItem[] {
  return meetings.map((m) => ({
    id: `meeting:${m.meetingId}`, projectId: projectKey, source: 'meeting' as const, sourceId: m.meetingId, title: m.title,
    text: [m.summary ?? '', ...(m.decisions ?? []), m.transcript].filter(Boolean).join('. '),
    url: /^https?:\/\//.test(m.sourceReference) ? m.sourceReference.split(' ')[0] as string : siteUrl.replace(/\/$/, '') + '/',
    recordedAt: /^\d{4}-\d{2}-\d{2}/.test(m.date) ? new Date(m.date).toISOString() : retrievedAt, retrievedAt, isMock: false,
  }));
}
