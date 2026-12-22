import type { JiraIssue } from '../../../modules/deadline-impact/src/adapters/jira';
import { failed, type Http } from './http';
import type { JiraRequester } from './ports';

const MAX_PAGES = 5; // bounds function time and read cost on large projects

export function createJiraRequester(http: Http): JiraRequester {
  return {
    async searchIssues(jql, fields, expandChangelog) {
      const out: JiraIssue[] = [];
      let nextPageToken: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const r = await http.jira('POST', '/rest/api/3/search/jql', {
          jql, fields, maxResults: 100, nextPageToken, expand: expandChangelog ? 'changelog' : undefined,
        });
        if (!r.ok) throw failed('Jira search', r);
        out.push(...((r.body?.issues ?? []) as JiraIssue[]));
        nextPageToken = r.body?.nextPageToken;
        if (!nextPageToken) break;
      }
      return out;
    },
    async listProjects() {
      const r = await http.jira('GET', '/rest/api/3/project/search?maxResults=100');
      if (!r.ok) throw failed('Jira project list', r);
      return ((r.body?.values ?? []) as { key: string; name: string }[]).map((p) => ({ key: p.key, name: p.name }));
    },
  };
}
