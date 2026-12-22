import api, { assumeTrustedRoute } from '@forge/api';

/**
 * One thin seam over Forge's product requests, so every service is testable with a fake.
 * Paths must already be encoded by the caller (use encodeURIComponent on every dynamic part).
 */
export interface HttpResult { ok: boolean; status: number; body: any }

export interface Http {
  jira(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<HttpResult>;
  confluence(method: 'GET', path: string): Promise<HttpResult>;
}

async function read(res: { ok: boolean; status: number; text(): Promise<string> }): Promise<HttpResult> {
  const text = await res.text();
  let body: unknown = null;
  if (text) { try { body = JSON.parse(text); } catch { body = text; } }
  return { ok: res.ok, status: res.status, body };
}

/** `user` keeps each viewer's own Jira permissions. `app` is for scheduled jobs with no viewer. */
export function createHttp(as: 'user' | 'app' = 'user'): Http {
  const client = () => (as === 'user' ? api.asUser() : api.asApp());
  const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
  return {
    async jira(method, path, body) {
      return read(await client().requestJira(assumeTrustedRoute(path), {
        method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }));
    },
    async confluence(method, path) {
      return read(await client().requestConfluence(assumeTrustedRoute(path), { method, headers }));
    },
  };
}

export const failed = (what: string, r: HttpResult): Error =>
  new Error(`${what} failed (${r.status})${typeof r.body === 'string' ? `: ${r.body.slice(0, 200)}` : ''}`);
