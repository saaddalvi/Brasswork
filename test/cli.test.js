import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fakeEndpoint, jsonLines, reply } from './helpers.js';

const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const DATA = fileURLToPath(new URL('../data', import.meta.url));

/**
 * Runs the command in a fresh folder, with no model settings in the environment unless given. It
 * does not block, so that a fake endpoint in this process can answer it.
 */
async function cli(t, args, env = {}, command = CLI) {
  const cwd = mkdtempSync(join(tmpdir(), 'intake-cli-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const options = { cwd, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' };
  const done = await new Promise((resolve) => {
    execFile(process.execPath, [command, ...args], options, (error, stdout, stderr) =>
      resolve({ status: error ? error.code : 0, stdout, stderr }),
    );
  });
  return { ...done, out: join(cwd, 'out') };
}

/** The three model settings, pointing at an endpoint. */
const settingsFor = ({ baseUrl }) => ({ LLM_BASE_URL: baseUrl, LLM_MODEL: 'm', LLM_API_KEY: 'k' });

const FILES = [
  'current_applications.jsonl',
  'drafts.jsonl',
  'rejected.csv',
  'rule_checks.csv',
  'superseded.csv',
];

test('offline, the command writes every file from the supplied data without changing it', async (t) => {
  const input = () => readdirSync(DATA).map((file) => readFileSync(join(DATA, file), 'base64'));
  const before = input();
  const done = await cli(t, ['--input', DATA, '--output', 'out', '--offline']);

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

test('offline, no request is made even when the model settings are there', async (t) => {
  const endpoint = await fakeEndpoint(t, () => reply());
  const args = ['--input', DATA, '--output', 'out', '--offline'];
  const done = await cli(t, args, settingsFor(endpoint));

  assert.equal(done.status, 0, done.stderr);
  assert.equal(endpoint.requests.length, 0);
});

test('without --offline, missing model settings stop the command before it writes', async (t) => {
  const done = await cli(t, ['--input', DATA, '--output', 'out'], { LLM_BASE_URL: 'http://localhost' });

  assert.equal(done.status, 1);
  assert.match(done.stderr, /Set LLM_MODEL and LLM_API_KEY, or run with --offline/);
  assert.equal(existsSync(done.out), false);
});

test('with the model settings, the command writes a model draft for every current application', async (t) => {
  const endpoint = await fakeEndpoint(t, (n) => (n === 1 ? { status: 429, headers: { 'retry-after': '3600' } } : reply()));
  const done = await cli(t, ['--input', DATA, '--output', 'out'], settingsFor(endpoint));

  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(readdirSync(done.out).sort(), FILES);
  const drafts = jsonLines(readFileSync(join(done.out, 'drafts.jsonl'), 'utf8'));
  assert.equal(drafts.length, endpoint.requests.length);
  assert.deepEqual(
    drafts.map((draft) => draft.drafted_by),
    ['offline-fallback', ...drafts.slice(1).map(() => 'llm')],
  );
  assert.match(done.stderr, new RegExp(`${drafts[0].application_id}: .*HTTP 429`));
  assert.match(done.stderr, new RegExp(`Drafted ${drafts.length} of ${drafts.length}`));
  assert.match(done.stdout, /1 of them offline because the model gave no usable draft/);
});

test('bad arguments or an unreadable input folder give a message, not a stack trace', async (t) => {
  for (const [args, message] of [
    [[], /--input and --output are required/],
    [['--input', DATA, '--output', 'out', '--ofline'], /Unknown option '--ofline'/],
    [['--input', 'nowhere', '--output', 'out', '--offline'], /applications\.jsonl/],
  ]) {
    const done = await cli(t, args);
    assert.equal(done.status, 1);
    assert.match(done.stderr, message);
    assert.doesNotMatch(done.stderr, /\n\s+at /);
  }
});

const EVAL = fileURLToPath(new URL('../src/eval-cli.js', import.meta.url));

test('the evaluation command measures the offline drafter on the supplied sample', async (t) => {
  const done = await cli(t, ['--data', DATA, '--output', 'out', '--offline'], {}, EVAL);

  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(readdirSync(done.out).sort(), ['eval', 'eval.md']);
  assert.match(done.stdout, /Wrote .*eval\.md/);
});

test('the evaluation command names missing model settings and writes nothing', async (t) => {
  const done = await cli(t, ['--output', 'out'], { LLM_BASE_URL: 'http://localhost:1/v1' }, EVAL);

  assert.equal(done.status, 1);
  assert.match(done.stderr, /Set LLM_MODEL and LLM_API_KEY, or run with --offline/);
  assert.ok(!existsSync(done.out));
});

test('the evaluation command uses the model in the settings and says when drafts fell back', async (t) => {
  const endpoint = await fakeEndpoint(t, () => ({ status: 500, headers: { 'retry-after': '0' } }));
  const done = await cli(t, ['--data', DATA, '--output', 'out'], settingsFor(endpoint), EVAL);

  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /90 of 90 drafts were offline fallbacks/);
});
