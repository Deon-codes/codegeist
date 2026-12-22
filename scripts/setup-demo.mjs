import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/** Adds the demo settings that are missing from .env, with a new random password for each account. Git ignores .env. */
const path = new URL('../.env', import.meta.url);
const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
const current = parseEnv(text);
const password = () => randomBytes(12).toString('base64url');
const wanted = {
  CHRONOSYNC_DEMO_MODE: 'true',
  CHRONOSYNC_DEMO_LEAD_EMAIL: 'lead@chronosync.example',
  CHRONOSYNC_DEMO_LEAD_PASSWORD: password(),
  CHRONOSYNC_DEMO_EMPLOYEE_EMAIL: 'employee@chronosync.example',
  CHRONOSYNC_DEMO_EMPLOYEE_PASSWORD: password(),
};
const missing = Object.entries(wanted).filter(([name]) => !current[name]);
if (missing.length) {
  // Later lines win, so an empty value copied from .env.example is replaced.
  writeFileSync(path, `${text}${text && !text.endsWith('\n') ? '\n' : ''}\n# Demo accounts, for development only\n${missing.map(([name, value]) => `${name}=${value}`).join('\n')}\n`, { mode: 0o600 });
}
console.log(missing.length ? 'Demo accounts added to .env.' : 'Demo accounts are already in .env.');
if (current.CHRONOSYNC_DEMO_MODE && current.CHRONOSYNC_DEMO_MODE !== 'true') console.log('CHRONOSYNC_DEMO_MODE is not "true", so they stay off.');
console.log('The emails and passwords are in that file. Start with: npm run workspace');
