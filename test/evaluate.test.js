import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { runEval } from '../src/evaluate.js';
import { fakeEndpoint, reply, sampleFolders } from './helpers.js';

/** A labelled sample, in the format of labelled_sample.jsonl. */
function sample(id, experience, tags, needsReview = false) {
  return {
    sample_id: id,
    experience,
    project_idea: '',
    expected_tags: tags,
    expected_needs_review: needsReview,
  };
}

const SAMPLES = [
  sample('A', 'I carve spoons.', ['woodworking']),
  sample('B', 'I mend my own clothes.', ['textiles']),
  sample('C', '', [], true),
];

/** The experience text a request to the fake endpoint was about. */
const experienceIn = (request) => JSON.parse(request.body.messages.at(-1).content).experience;

/** Evaluates a model at a fake endpoint whose replies are chosen by `respond`. */
async function evaluate(t, respond, { samples = SAMPLES, folders, model = {} } = {}) {
  const endpoint = await fakeEndpoint(t, respond);
  const at = folders ?? sampleFolders(t, samples);
  const settings = {
    baseUrl: endpoint.baseUrl,
    model: 'test-model',
    apiKey: 'test-key',
    wait: async () => {},
    ...model,
  };
  const counts = await runEval({ dataDir: at.dataDir, outputDir: at.outputDir, model: settings });
  return { ...at, counts, requests: endpoint.requests, report: at.read('eval.md') };
}

/** Tags A rightly, calls B woodworking too, and raises no flag of its own. */
const woodForAll = (count, request) => reply({ tags: experienceIn(request) ? ['woodworking'] : [] });

/** The lines of one model's part of the report, from its heading to the next model's. */
function partFor(report, name) {
  const start = report.indexOf(`## ${name}`);
  assert.ok(start >= 0, `no part for ${name} in:\n${report}`);
  const end = report.indexOf('\n## ', start + 1);
  return report.slice(start, end < 0 ? report.length : end).split('\n');
}

function assertLines(lines, ...expected) {
  for (const line of expected) assert.ok(lines.includes(line), `no line ${line} in:\n${lines.join('\n')}`);
}

test('each sample is drafted three times and tags are scored against the labels', async (t) => {
  const { requests, report } = await evaluate(t, woodForAll);

  assert.equal(requests.length, 9);
  assertLines(
    partFor(report, 'test-model'),
    '| woodworking | 3 | 3 | 0 | 0.50 (3/6) | 1.00 (3/3) |',
    '| textiles | 0 | 0 | 3 | – | 0.00 (0/3) |',
    '| all tags | 3 | 3 | 3 | 0.50 (3/6) | 0.50 (3/6) |',
    'Exact tag match: 0.67 (6/9)',
  );
});

test('needs_review is counted against the staff flag in all four ways', async (t) => {
  const samples = [
    sample('A', 'I carve spoons.', [], true), // staff flag it; neither code nor model does
    sample('B', 'I have asthma.', [], true), // both flag it
    sample('C', 'I have a medical question.', [], false), // only the draft flags it
    sample('D', 'I knit.', [], false),
    sample('E', 'I sew.', [], false),
  ];
  const { report } = await evaluate(t, () => reply(), { samples });

  assertLines(
    partFor(report, 'test-model'),
    '| Staff: needs review | 3 | 3 |',
    '| Staff: no review | 3 | 6 |',
  );
});

test('fallback drafts are counted and listed apart, and left out of the figures', async (t) => {
  const failsOnB = (count, request) =>
    experienceIn(request) === SAMPLES[1].experience ? { status: 500 } : woodForAll(count, request);
  const { counts, report } = await evaluate(t, failsOnB);

  assert.deepEqual(counts, { drafts: 9, fallbacks: 3 });
  assertLines(
    partFor(report, 'test-model'),
    '**3 of 9 drafts are offline fallbacks, because the model gave no usable draft. ' +
      'They are left out of the figures below, which cover only the other 6.**',
    '| B | 1, 2, 3 | HTTP 500 |',
    '| textiles | 0 | 0 | 0 | – | – |',
    'Exact tag match: 1.00 (6/6)',
  );
});

test('a model that never answers usefully gets no figures of its own', async (t) => {
  const { report } = await evaluate(t, () => ({ content: 'no idea' }));

  assertLines(
    partFor(report, 'test-model'),
    '| all tags | 0 | 0 | 0 | – | – |',
    'Exact tag match: –',
  );
});

/** Tags every sample as labelled, except that A is called textiles in the second run. */
function wrongOnceOnA(count, request) {
  const labelled = SAMPLES.find((s) => s.experience === experienceIn(request)).expected_tags;
  return reply({ tags: count === 4 ? ['textiles'] : labelled });
}

test('failing cases are listed with what was expected, what was drafted and the text', async (t) => {
  const { report } = await evaluate(t, wrongOnceOnA);

  assertLines(partFor(report, 'test-model'), '| A | 2 | woodworking | textiles | no | no |');
  assert.ok(!report.includes('| B |'), 'a sample that was always right is not listed');
  assertLines(partFor(report, 'Text of the failing samples'), '| A | I carve spoons. |  |');
});

test('each run is scored on its own and samples that changed between runs are named', async (t) => {
  const { report } = await evaluate(t, wrongOnceOnA);

  const timeless = partFor(report, 'test-model').map((line) => line.replace(/\d+\.\d\d s \|$/, 't |'));
  assertLines(
    timeless,
    '| 1 | 3 | 0 | 1.00 (2/2) | 1.00 (2/2) | 1.00 (3/3) | 1.00 (3/3) | t |',
    '| 2 | 3 | 0 | 0.50 (1/2) | 0.50 (1/2) | 0.67 (2/3) | 1.00 (3/3) | t |',
    'Samples whose tags differed between runs: 1 of 3 (A)',
    'Samples whose needs_review differed between runs: 0 of 3',
  );
});

test('sample text cannot break out of the report tables', async (t) => {
  const samples = [sample('X', 'a | b\n## Heading <b>', ['textiles'])];
  const { report } = await evaluate(t, () => reply(), { samples });

  assertLines(
    partFor(report, 'Text of the failing samples'),
    '| X | a \\| b \\#\\# Heading \\<b\\> |  |',
  );
});

test('draft time leaves out the waits between attempts, which are reported apart', async (t) => {
  const limitedOnce = (count, request) =>
    count === 1 ? { status: 429, headers: { 'retry-after': '1' } } : woodForAll(count, request);
  const { read, report } = await evaluate(t, limitedOnce, { model: { wait: () => sleep(400) } });

  const [first] = JSON.parse(read('eval/test-model.json')).runs[0];
  assert.ok(first.waitedMs >= 390, `waited ${first.waitedMs}`);
  assert.ok(first.ms < 390, `drafted in ${first.ms}`);
  const lines = partFor(report, 'test-model');
  assert.ok(lines.some((line) => /^Draft time: median 0\.\d\d s, slowest 0\.[0-3]\d s/.test(line)), report);
  assert.ok(lines.some((line) => /^Waiting between attempts, .*: 0\.[34]\d s/.test(line)), report);
});

test('models run one at a time appear together, each named with its endpoint', async (t) => {
  const first = await evaluate(t, woodForAll);
  const second = await evaluate(t, () => reply(), { folders: first, model: { model: 'org/other:3b' } });

  assert.deepEqual(readdirSync(join(first.outputDir, 'eval')), ['org-other-3b.json', 'test-model.json']);
  for (const name of ['test-model', 'org/other:3b']) {
    assert.match(partFor(second.report, name).join('\n'), /Endpoint: 127\.0\.0\.1:\d+, on this machine \(/);
  }
  const compared = partFor(second.report, 'Comparison').filter((line) => /^\| (test|org)/.test(line));
  assert.equal(compared.length, 2);
  assert.ok(!second.report.includes('test-key'));
});

test('running a model again replaces its saved results', async (t) => {
  const first = await evaluate(t, woodForAll);
  const again = await evaluate(t, () => reply(), { folders: first });

  assert.deepEqual(readdirSync(join(first.outputDir, 'eval')), ['test-model.json']);
  assertLines(partFor(again.report, 'test-model'), '| all tags | 0 | 0 | 6 | – | 0.00 (0/6) |');
});

test('saved results from other samples are left out and named', async (t) => {
  const first = await evaluate(t, woodForAll);
  first.writeSamples([sample('Z', 'I weld.', ['metalwork'])]);
  const { report } = await evaluate(t, () => reply(), { folders: first, model: { model: 'new' } });

  assert.ok(!report.includes('## test-model'), report);
  assert.match(report, /Left out: eval\/test-model\.json .*Run that model again\./);
});

test('without a model the keyword drafter is measured, with no network', async (t) => {
  const at = sampleFolders(t, SAMPLES);
  t.mock.method(globalThis, 'fetch', () => assert.fail('a request was made'));
  const counts = await runEval({ dataDir: at.dataDir, outputDir: at.outputDir, model: null });

  assert.deepEqual(counts, { drafts: 9, fallbacks: 0 });
  const lines = partFor(at.read('eval.md'), 'offline keyword lists');
  assert.ok(lines.some((line) => line.startsWith('No network calls.')));
  assertLines(
    lines,
    '| textiles | 3 | 0 | 0 | 1.00 (3/3) | 1.00 (3/3) |',
  );
});

test('saved results under other sample ids are left out, not a crash', async (t) => {
  const first = await evaluate(t, woodForAll);
  first.writeSamples(SAMPLES.map((each) => ({ ...each, sample_id: `new-${each.sample_id}` })));
  const { report } = await evaluate(t, () => reply(), { folders: first, model: { model: 'new' } });

  assert.ok(!report.includes('## test-model'), report);
  assert.match(report, /Left out: eval\/test-model\.json /);
});

test('a sample that cannot be scored stops the run before any draft, naming its line', async (t) => {
  const good = SAMPLES[0];
  const bad = [
    [[good, { ...SAMPLES[1], expected_tags: undefined }], /line 2: .*expected_tags/],
    [[good, { ...SAMPLES[1], expected_needs_review: 'no' }], /line 2: .*expected_needs_review/],
    [[good, { ...SAMPLES[1], sample_id: 'A' }], /line 2: .*sample_id/],
    [[good, null], /line 2: .*not a JSON object/],
    [[], /no samples/],
  ];
  for (const [samples, message] of bad) {
    const at = sampleFolders(t, samples);
    await assert.rejects(runEval({ ...at, model: null }), message);
    assert.ok(!existsSync(at.outputDir));
  }
});

test('a byte order mark at the start of the samples is ignored', async (t) => {
  const at = sampleFolders(t, SAMPLES);
  const file = join(at.dataDir, 'labelled_sample.jsonl');
  writeFileSync(file, `﻿${readFileSync(file, 'utf8')}`);

  assert.deepEqual(await runEval({ ...at, model: null }), { drafts: 9, fallbacks: 0 });
});
