import api, { route } from '@forge/api';
import type { JiraIssue } from '../../../modules/deadline-impact/src/adapters/jira';
import type { JiraRequester } from './ports';

const MAX_PAGES = 5; // bounds function time and read cost on large projects

/** Real requester. asUser keeps Jira permissions per viewer. */
export function createJiraRequester(as: 'user' | 'app' = 'user'): JiraRequester {
  const client = () => (as === 'user' ? api.asUser() : api.asApp());
  return {
    async searchIssues(jql, fields, expandChangelog) {
      const out: JiraIssue[] = [];
      let nextPageToken: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const res = await client().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            jql, fields, maxResults: 100, nextPageToken,
            expand: expandChangelog ? 'changelog' : undefined,
          }),
        });
        if (!res.ok) throw new Error(`Jira search failed: ${res.status}`);
        const body = (await res.json()) as { issues?: JiraIssue[]; nextPageToken?: string };
        out.push(...(body.issues ?? []));
        nextPageToken = body.nextPageToken;
        if (!nextPageToken) break;
      }
      return out;
    },
    async listProjects() {
      const res = await client().requestJira(route`/rest/api/3/project/search?maxResults=50`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`Jira project list failed: ${res.status}`);
      const body = (await res.json()) as { values?: { key: string; name: string }[] };
      return (body.values ?? []).map((p) => ({ key: p.key, name: p.name }));
    },
  };
}
