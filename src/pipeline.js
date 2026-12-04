import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitSuperseded } from './applicants.js';
import { toCsv } from './csv.js';
import { offlineDraft } from './offline-draft.js';
import { readApplications } from './read.js';
import { checkRules } from './rules.js';

/**
 * Reads the data folder, writes the pipeline's files to the output folder and returns how many
 * lines were rejected, applications superseded and drafts written. Drafting is offline.
 */
export function runPipeline({ inputDir, outputDir }) {
  const text = readFileSync(join(inputDir, 'applications.jsonl'), 'utf8');
  const { applications, rejected, lineOf } = readApplications(text);
  const { current, superseded } = splitSuperseded(applications);
  const config = JSON.parse(readFileSync(join(inputDir, 'areas.json'), 'utf8'));
  const ruleChecks = current.flatMap((application) => checkRules(application, config));

  mkdirSync(outputDir, { recursive: true });
  const write = (file, columns, rows) => writeFileSync(join(outputDir, file), toCsv(columns, rows));
  write('rejected.csv', ['line_number', 'application_id', 'reason'], rejected);
  write('superseded.csv', ['application_id', 'replaced_by'], superseded);
  write('rule_checks.csv', ['application_id', 'area_id', 'check', 'result', 'detail'], ruleChecks);
  const writeLines = (file, lines) =>
    writeFileSync(join(outputDir, file), lines.map((line) => `${line}\n`).join(''));
  const drafts = current.map((application) => JSON.stringify(offlineDraft(application, config)));
  writeLines('drafts.jsonl', drafts);
  // For the review app. The lines are copied rather than rebuilt from the parsed values, so the app
  // sees what was typed, and a deeply nested value cannot overflow the stack.
  writeLines('current_applications.jsonl', current.map((application) => lineOf.get(application)));
  return { rejected: rejected.length, superseded: superseded.length, drafts: drafts.length };
}
