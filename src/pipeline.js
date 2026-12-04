import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitSuperseded } from './applicants.js';
import { toCsv } from './csv.js';
import { modelClient } from './model-client.js';
import { modelDraft } from './model-draft.js';
import { offlineDraft } from './offline-draft.js';
import { readApplications } from './read.js';
import { checkRules } from './rules.js';

/** Reads the data folder and works out everything except the drafts. */
function prepare(inputDir) {
  const text = readFileSync(join(inputDir, 'applications.jsonl'), 'utf8');
  const { applications, rejected, lineOf } = readApplications(text);
  const { current, superseded } = splitSuperseded(applications);
  const config = JSON.parse(readFileSync(join(inputDir, 'areas.json'), 'utf8'));
  const ruleChecks = current.flatMap((application) => checkRules(application, config));
  return { rejected, superseded, current, lineOf, config, ruleChecks };
}

/** Writes every output file and returns how many lines, applications and drafts there were. */
function writeOutput(outputDir, { rejected, superseded, current, lineOf, ruleChecks }, drafts) {
  const write = (file, columns, rows) => writeFileSync(join(outputDir, file), toCsv(columns, rows));
  write('rejected.csv', ['line_number', 'application_id', 'reason'], rejected);
  write('superseded.csv', ['application_id', 'replaced_by'], superseded);
  write('rule_checks.csv', ['application_id', 'area_id', 'check', 'result', 'detail'], ruleChecks);
  const writeLines = (file, lines) =>
    writeFileSync(join(outputDir, file), lines.map((line) => `${line}\n`).join(''));
  writeLines('drafts.jsonl', drafts.map((draft) => JSON.stringify(draft)));
  // For the review app. The lines are copied rather than rebuilt from the parsed values, so the app
  // sees what was typed, and a deeply nested value cannot overflow the stack.
  writeLines('current_applications.jsonl', current.map((application) => lineOf.get(application)));
  const fallbacks = drafts.filter((draft) => draft.drafted_by === 'offline-fallback').length;
  return {
    rejected: rejected.length,
    superseded: superseded.length,
    drafts: drafts.length,
    fallbacks,
  };
}

/**
 * Reads the data folder, writes the pipeline's files to the output folder and returns how many
 * lines were rejected, applications superseded, drafts written and drafts that fell back to offline
 * because a model failed. Drafts are written offline, with no network calls.
 */
export function runPipeline({ inputDir, outputDir }) {
  const prepared = prepare(inputDir);
  mkdirSync(outputDir, { recursive: true });
  const drafts = prepared.current.map((application) => offlineDraft(application, prepared.config));
  return writeOutput(outputDir, prepared, drafts);
}

/**
 * As `runPipeline`, with the drafts written by a model, one application at a time. `model` is
 * `{ baseUrl, model, apiKey }`. `onFailure(applicationId, reason)` is told of each application the
 * model gave no usable draft for, and `onProgress(done, total)` of each draft finished. The files are
 * written together once every draft is done, so a run that is interrupted while drafting leaves the
 * previous output as it was.
 */
export async function runPipelineWithModel({
  inputDir,
  outputDir,
  model,
  onFailure = () => {},
  onProgress = () => {},
}) {
  const prepared = prepare(inputDir);
  mkdirSync(outputDir, { recursive: true }); // before drafting, which takes a while
  const client = modelClient(model);
  const drafts = [];
  for (const application of prepared.current) {
    drafts.push(await modelDraft(application, prepared.config, client, onFailure));
    onProgress(drafts.length, prepared.current.length);
  }
  return writeOutput(outputDir, prepared, drafts);
}
