import { invoke } from '@forge/bridge';

/**
 * Entry for the Jira (Forge Custom UI) build. The workspace talks to the ChronoSync server over
 * `fetch('/api/...')`. Inside Jira there is no such server, so those calls go to the Forge app instead.
 * The workspace itself is not changed: it still gets ordinary JSON responses with ordinary status codes.
 */
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url;
  if (!url.startsWith('/api/')) return nativeFetch(input, init);
  try {
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : undefined;
    const result = (await invoke('api', { method, path: url.split('?')[0], body })) as { status: number; body: unknown };
    return reply(result.status, result.body);
  } catch {
    return reply(502, { error: 'ChronoSync could not reach its Jira app. Reload the page.' });
  }
};

await import('./main');
