import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

const HIGH_PRIORITY_NAMES = new Set(['highest', 'high', 'critical', 'blocker']);

function isHighPriority(priorityName) {
  return typeof priorityName === 'string' && HIGH_PRIORITY_NAMES.has(priorityName.toLowerCase());
}

function classifyStatus(status) {
  const categoryKey = status?.statusCategory?.key;
  if (categoryKey === 'new') return 'open';
  if (categoryKey === 'indeterminate') return 'inProgress';
  if (categoryKey === 'done') return 'done';

  const name = (status?.name || '').toLowerCase();
  if (name === 'done' || name === 'closed' || name === 'resolved') return 'done';
  if (name.includes('progress') || name.includes('review')) return 'inProgress';
  return 'open';
}

function buildObservation(projectKey, total, openCount, inProgressCount, highPriorityCount) {
  if (total === 0) {
    return `No issues were found in project ${projectKey}.`;
  }
  const unresolvedCount = openCount + inProgressCount;
  const issueWord = unresolvedCount === 1 ? 'issue' : 'issues';
  const highWord = highPriorityCount === 1 ? 'issue' : 'issues';
  return `Your project has ${unresolvedCount} unresolved ${issueWord}, including ${highPriorityCount} high-priority ${highWord}.`;
}

resolver.define('analyseProject', async (req) => {
  const rawKey = req?.payload?.projectKey;
  const projectKey = typeof rawKey === 'string' ? rawKey.trim().toUpperCase() : '';

  if (!/^[A-Z][A-Z0-9_]*$/.test(projectKey)) {
    return {
      ok: false,
      error: 'Please enter a valid Jira project key (e.g., PROJ).',
    };
  }

  try {
    const jql = `project = "${projectKey}" ORDER BY created DESC`;
    const response = await api.asUser().requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&fields=summary,status,priority&maxResults=100`,
      {
        headers: {
          Accept: 'application/json',
        },
      }
    );

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          error: `Permission denied when accessing project ${projectKey} (HTTP ${response.status}).`,
        };
      }
      if (response.status === 400 || response.status === 404) {
        return {
          ok: false,
          error: `Project "${projectKey}" was not found or is invalid (HTTP ${response.status}).`,
        };
      }
      return {
        ok: false,
        error: `Jira API request failed with status ${response.status}.`,
      };
    }

    const data = await response.json();
    const issues = Array.isArray(data?.issues) ? data.issues : [];

    let openCount = 0;
    let inProgressCount = 0;
    let doneCount = 0;
    const highPriorityIssues = [];

    for (const issue of issues) {
      const bucket = classifyStatus(issue?.fields?.status);
      if (bucket === 'open') openCount += 1;
      else if (bucket === 'inProgress') inProgressCount += 1;
      else doneCount += 1;

      const priorityName = issue?.fields?.priority?.name || '';
      if (isHighPriority(priorityName)) {
        highPriorityIssues.push({
          key: issue.key,
          summary: issue?.fields?.summary || '(No summary)',
          priority: priorityName,
        });
      }
    }

    return {
      ok: true,
      projectKey,
      total: issues.length,
      openCount,
      inProgressCount,
      doneCount,
      highPriorityCount: highPriorityIssues.length,
      highPriorityIssues,
      observation: buildObservation(
        projectKey,
        issues.length,
        openCount,
        inProgressCount,
        highPriorityIssues.length
      ),
    };
  } catch (err) {
    return {
      ok: false,
      error: `Failed to retrieve issues from Jira: ${err?.message || 'Unknown error'}`,
    };
  }
});

export const handler = resolver.getDefinitions();
