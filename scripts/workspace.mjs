import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const packages = ['.', 'modules/deadline-impact', 'modules/personal-execution', 'modules/project-drift'];
const missing = packages.filter((entry) => !existsSync(join(root, entry, 'node_modules')));

if (missing.length) {
  console.error('Dependencies are missing in: ' + missing.join(', '));
  console.error('Install them once before starting the workspace:');
  console.error('  npm ci');
  console.error('  npm --prefix modules/deadline-impact ci');
  console.error('  npm --prefix modules/personal-execution ci');
  console.error('  npm --prefix modules/project-drift ci');
  process.exit(1);
}

const children = [];
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exitCode = code;
}

function start(name, args, cwd) {
  const child = spawn(npm, args, { cwd, stdio: 'inherit', env: { ...process.env, CHRONOSYNC_APP_URL: 'http://127.0.0.1:5176' } });
  children.push(child);
  child.on('error', (error) => {
    console.error(`${name} could not start: ${error.message}`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (stopping) return;
    console.error(`${name} stopped.`);
    stop(code ?? 1);
  });
  return child;
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

start('ChronoSync server', ['start'], join(root, 'modules/personal-execution'));
start('Unified workspace', ['run', 'dev'], join(root, 'modules/deadline-impact'));
