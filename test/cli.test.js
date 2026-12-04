import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const DATA = fileURLToPath(new URL('../data', import.meta.url));

/** Runs the command in a fresh folder, with no model settings in the environment unless given. */
function cli(t, args, env = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'intake-cli-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const done = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    env: { PATH: process.env.PATH, ...env },
    encoding: 'utf8',
  });
  return { ...done, out: join(cwd, 'out') };
}

const FILES = [
  'current_applications.jsonl',
  'drafts.jsonl',
  'rejected.csv',
  'rule_checks.csv',
  'superseded.csv',
];

test('offline, the command writes every file from the supplied data without changing it', (t) => {
  const input = () => readdirSync(DATA).map((file) => readFileSync(join(DATA, file), 'base64'));
  const before = input();
  const done = cli(t, ['--input', DATA, '--output', 'out', '--offline']);

  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(readdirSync(done.out).sort(), FILES);
  assert.deepEqual(input(), before);

  const lines = (file) => readFileSync(join(done.out, file), 'utf8').split('\n').filter(Boolean);
  const total = readFileSync(join(DATA, 'applications.jsonl'), 'utf8').trimEnd().split('\n').length;
  const rejected = lines('rejected.csv').length - 1;
  const superseded = lines('superseded.csv').length - 1;
  assert.equal(lines('drafts.jsonl').length, total - rejected - superseded);
  assert.equal(lines('current_applications.jsonl').length, lines('drafts.jsonl').length);
  assert.match(done.stdout, new RegExp(`${lines('drafts.jsonl').length} drafts`));
});

test('without --offline, missing model settings stop the command before it writes', (t) => {
  const done = cli(t, ['--input', DATA, '--output', 'out'], { LLM_BASE_URL: 'http://localhost' });

  assert.equal(done.status, 1);
  assert.match(done.stderr, /Set LLM_MODEL and LLM_API_KEY, or run with --offline/);
  assert.equal(existsSync(done.out), false);
});

test('without --offline, it says that model drafting is not built yet', (t) => {
  const env = { LLM_BASE_URL: 'http://localhost', LLM_MODEL: 'm', LLM_API_KEY: 'k' };
  const done = cli(t, ['--input', DATA, '--output', 'out'], env);

  assert.equal(done.status, 1);
  assert.match(done.stderr, /Model drafting is not built yet/);
  assert.equal(existsSync(done.out), false);
});

test('bad arguments or an unreadable input folder give a message, not a stack trace', (t) => {
  for (const [args, message] of [
    [[], /--input and --output are required/],
    [['--input', DATA, '--output', 'out', '--ofline'], /Unknown option '--ofline'/],
    [['--input', 'nowhere', '--output', 'out', '--offline'], /applications\.jsonl/],
  ]) {
    const done = cli(t, args);
    assert.equal(done.status, 1);
    assert.match(done.stderr, message);
    assert.doesNotMatch(done.stderr, /\n\s+at /);
  }
});
