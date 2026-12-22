import { createDailyService } from './daily-service';
import { createDriftService } from './drift-service';
import { createDeadlineProvider } from './providers';
import { createHttp, type Http } from './http';
import { createJiraRequester } from './jira-requester';
import { createPersonalService } from './personal-service';
import { createProjectConfigService } from './project-config';
import { kvStore, type Store } from './store';

/** Wires every module to the same Jira, storage and clock. One call per request. */
export function createServices(opts: { siteUrl: string; http?: Http; store?: Store; now?: () => string }) {
  const http = opts.http ?? createHttp('user');
  const store = opts.store ?? kvStore;
  const now = opts.now ?? (() => new Date().toISOString());
  const jira = createJiraRequester(http);
  const siteUrl = opts.siteUrl;

  const config = createProjectConfigService(store, now);
  const personal = createPersonalService({ store, http, siteUrl, now });
  const daily = createDailyService({ search: jira, siteUrl, now });
  const drift = createDriftService({ store, http, search: jira, siteUrl, now, personal, getConfig: config.get });
  const deadlines = (projectKey?: string) => createDeadlineProvider(
    { jira, siteUrl, getConfig: config.get, today: () => now().slice(0, 10) },
    {
      commitments: { commitments: async () => (await personal.commitments()) as never },
      contributions: { contributions: (projectId) => daily.contributions(projectId) },
    },
    now,
  )(projectKey);

  return { http, store, jira, config, personal, daily, drift, deadlines, now };
}
