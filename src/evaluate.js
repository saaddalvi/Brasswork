import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { evalReport } from './eval-report.js';
import { modelClient } from './model-client.js';
import { modelDraft } from './model-draft.js';
import { draftRequest } from './model-prompt.js';
import { offlineDraft } from './offline-draft.js';
import { isFallback } from './score.js';

// Measuring the drafting step against labelled_sample.jsonl. Each model's results are saved in the
// output folder's eval/ folder, and eval.md is written from all of them.

const RUNS = 3;
const OFFLINE = 'offline keyword lists';
const THIS_MACHINE = ['localhost', '127.0.0.1', '[::1]'];

function readSamples(dataDir) {
  const text = readFileSync(join(dataDir, 'labelled_sample.jsonl'), 'utf8');
  return text.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line));
}

/** A sample as the drafting step takes an application. A sample has only the two text fields. */
function toApplication({ sample_id, experience, project_idea }) {
  return { application_id: sample_id, applicant: {}, requested_areas: [], experience, project_idea };
}

/** Changes when the samples, the area list or the prompt do, so old results are not compared. */
function fingerprintOf(samples, config) {
  const asked = samples.map((sample) => draftRequest(toApplication(sample), config).messages);
  return createHash('sha256').update(JSON.stringify([config.as_of, asked])).digest('hex');
}

/** Where a model's requests go, without any user name or key that the address may hold. */
function whereIs(baseUrl) {
  const { host, hostname } = new URL(baseUrl);
  if (!THIS_MACHINE.includes(hostname)) return { endpoint: host, machine: '' };
  const memory = Math.round(totalmem() / 2 ** 30);
  return { endpoint: host, machine: `${cpus()[0].model}, ${memory} GB memory` };
}

/**
 * A function that makes one timed draft of a sample. `ms` is the time the draft took, less
 * `waitedMs`, the time spent waiting between attempts, mostly when rate-limited.
 */
function timedDrafter(model, config, tell) {
  let waitedMs = 0;
  let failure = '';
  let draftOf = (application) => offlineDraft(application, config);
  if (model) {
    const wait = model.wait ?? sleep;
    const client = modelClient({
      ...model,
      wait: async (milliseconds) => {
        const from = performance.now();
        await wait(milliseconds);
        waitedMs += performance.now() - from;
      },
    });
    const onFailure = (sampleId, reason) => {
      failure = reason;
      tell(sampleId, reason);
    };
    draftOf = (application) => modelDraft(application, config, client, onFailure);
  }
  return async (sample) => {
    waitedMs = 0;
    failure = '';
    const from = performance.now();
    const draft = await draftOf(toApplication(sample));
    const ms = performance.now() - from - waitedMs;
    return { sample_id: sample.sample_id, draft, ms, waitedMs, failure };
  };
}

const fileFor = (model) =>
  model ? `${model.model.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}.json` : 'offline.json';

/** Every saved result that matches the fingerprint, and the files of those that do not. */
function readSaved(folder, fingerprint, samples) {
  const byId = new Map(samples.map((sample) => [sample.sample_id, sample]));
  const evaluations = [];
  const leftOut = [];
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.json')).sort()) {
    const saved = JSON.parse(readFileSync(join(folder, file), 'utf8'));
    if (saved.fingerprint !== fingerprint) {
      leftOut.push(`eval/${file}`);
      continue;
    }
    const runs = saved.runs.map((run) =>
      run.map((result) => ({ ...result, sample: byId.get(result.sample_id) })),
    );
    evaluations.push({ ...saved, runs });
  }
  return { evaluations, leftOut };
}

/**
 * Drafts every labelled sample three times with the pipeline's drafting step, saves the results and
 * writes eval.md from every model's saved results. `model` is `{ baseUrl, model, apiKey }`, or null
 * for the offline drafter. `onFailure(sampleId, reason)` is told of each fallback and
 * `onProgress(done, total)` of each draft finished. Returns how many drafts were made and how many
 * were fallbacks.
 */
export async function runEval({
  dataDir,
  outputDir,
  model,
  onFailure = () => {},
  onProgress = () => {},
}) {
  const samples = readSamples(dataDir);
  const config = JSON.parse(readFileSync(join(dataDir, 'areas.json'), 'utf8'));
  const folder = join(outputDir, 'eval');
  mkdirSync(folder, { recursive: true }); // before drafting, which takes a while
  const where = model ? whereIs(model.baseUrl) : { endpoint: '', machine: '' };
  const draft = timedDrafter(model, config, onFailure);

  const runs = [];
  const total = RUNS * samples.length;
  for (let run = 0; run < RUNS; run += 1) {
    const results = [];
    for (const [index, sample] of samples.entries()) {
      results.push(await draft(sample));
      onProgress(run * samples.length + index + 1, total);
    }
    runs.push(results);
  }

  const fingerprint = fingerprintOf(samples, config);
  const saved = {
    name: model ? model.model : OFFLINE,
    ...where,
    date: new Date().toISOString().slice(0, 10),
    fingerprint,
    runs,
  };
  writeFileSync(join(folder, fileFor(model)), `${JSON.stringify(saved, null, 1)}\n`);
  const everything = readSaved(folder, fingerprint, samples);
  writeFileSync(join(outputDir, 'eval.md'), evalReport(everything));
  const results = runs.flat();
  return { drafts: results.length, fallbacks: results.filter(isFallback).length };
}
