#!/usr/bin/env node
/**
 * Test launcher.
 *
 * The API suite exercises the real database driver. Node ships `node:sqlite`
 * from 22.5 onwards; on older runtimes the suite falls back to the optional
 * better-sqlite3 binding. This launcher keeps `npm test` working on any
 * developer machine by re-running the suite with a compatible Node when the
 * current interpreter is too old for the built-in driver.
 */
import { spawnSync } from 'node:child_process';

const REQUIRED = [22, 5, 0];
const current = process.versions.node.split('.').map(Number);

function satisfies(version) {
  for (let i = 0; i < REQUIRED.length; i += 1) {
    const value = version[i] ?? 0;
    if (value > REQUIRED[i]) return true;
    if (value < REQUIRED[i]) return false;
  }
  return true;
}

const args = ['--test', ...(process.argv.slice(2).length ? process.argv.slice(2) : ['tests/api.test.mjs'])];

function run(command, commandArgs, options = {}) {
  return spawnSync(command, commandArgs, { stdio: 'inherit', env: process.env, ...options });
}

if (satisfies(current)) {
  const result = run(process.execPath, args);
  process.exit(result.status ?? 1);
}

console.log(
  `# node ${process.versions.node} is older than 22.5 (no built-in node:sqlite); looking for a newer runtime`,
);

const candidates = [
  ['node24', []],
  ['node22', []],
  ['npx', ['-y', 'node@24.24.0']],
];

for (const [command, prefix] of candidates) {
  const probe = spawnSync(command, [...prefix, '--version'], { encoding: 'utf8' });
  if (probe.status !== 0 || !probe.stdout) continue;
  const version = probe.stdout.trim().replace(/^v/, '');
  if (!satisfies(version.split('.').map(Number))) continue;
  console.log(`# running the suite with ${command} v${version}`);
  const result = run(command, [...prefix, ...args]);
  process.exit(result.status ?? 1);
}

console.error(
  '# no Node 22.5+ runtime was found. Install Node 22/24/26 (or the optional better-sqlite3 binding) and re-run `npm test`.',
);
process.exit(1);
