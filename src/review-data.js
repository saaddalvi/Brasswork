import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromCsv } from './csv.js';
import { jsonLines } from './json-lines.js';
import { normaliseText, scalarText } from './normalise.js';
import { requestedAreas } from './rules.js';

// The pipeline's output files the review app reads, and how each is read.
const FILES = {
  applications: ['current_applications.jsonl', jsonLines],
  drafts: ['drafts.jsonl', jsonLines],
  ruleChecks: ['rule_checks.csv', fromCsv],
};

/** The output folder cannot be shown. The message says what is wrong and what to run. */
export class OutputError extends Error {
  constructor(folder, problem) {
    const command = `npm run pipeline -- --input data --output "${folder}" --offline`;
    super(`${problem} Write the output again with: ${command} (leave out --offline to draft with a model)`);
  }
}

function readFiles(folder) {
  const read = {};
  const missing = [];
  for (const [name, [file, parse]] of Object.entries(FILES)) {
    try {
      read[name] = parse(readFileSync(join(folder, file), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw new OutputError(folder, `Cannot read ${file} in ${folder}: ${error.message}.`);
      }
      missing.push(file);
    }
  }
  if (missing.length > 0) {
    throw new OutputError(folder, `Missing from ${folder}: ${missing.join(', ')}.`);
  }
  return read;
}

// The CSV file cannot hold half a surrogate pair, which an id typed as an escape can contain, so ids
// are matched in the form the file holds.
const idText = (id) => String(id).toWellFormed();

/**
 * Every current application in an output folder, in the pipeline's order, each as
 * `{ id, application, draft, ruleChecks }`. The folder is read afresh, so a rerun shows at once.
 * Throws an `OutputError` if the folder cannot be shown.
 */
export function readReview(folder) {
  const files = readFiles(folder);
  const drafts = new Map(files.drafts.map((draft) => [idText(draft?.application_id), draft]));
  const checks = Map.groupBy(files.ruleChecks, (row) => row.application_id);
  return files.applications.map((application) => {
    const id = idText(application?.application_id);
    const draft = drafts.get(id);
    if (!draft) throw new OutputError(folder, `drafts.jsonl in ${folder} has no draft for ${id}.`);
    return { id, application, draft, ruleChecks: checks.get(id) ?? [] };
  });
}

const DEEPEST = 8; // levels of lists and objects shown; the data dictionary's fields need three

/** A copy of a typed value that can safely be sent and displayed, however deeply it is nested. */
function shown(value, depth = 0) {
  if (typeof value !== 'object' || value === null) return value;
  if (depth === DEEPEST) return '(nested too deeply to show)';
  if (Array.isArray(value)) return value.map((item) => shown(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, shown(item, depth + 1)]),
  );
}

/** What the detail view shows of one application. */
export function detailOf({ application, draft, ruleChecks }) {
  return { application: shown(application), draft, rule_checks: ruleChecks };
}

/** What the list shows of one application. */
export function summaryOf({ id, application, draft, ruleChecks }) {
  const count = (outcome) => ruleChecks.filter((row) => row.result === outcome).length;
  return {
    application_id: id,
    name: application.applicant.name,
    requested_areas: requestedAreas(application),
    tags: draft.tags,
    needs_review: draft.needs_review,
    drafted_by: draft.drafted_by,
    fails: count('fail'),
    unclear: count('unclear'),
  };
}

/** The text of an application and its draft that the list's text filter looks through. */
function searched({ application, draft }) {
  const { applicant } = application;
  return [
    application.application_id,
    applicant.name,
    applicant.email,
    applicant.phone,
    application.experience,
    application.project_idea,
    application.availability?.notes,
    draft.summary,
    ...draft.tags,
  ].map(scalarText);
}

/**
 * The entries that pass every filter given: `q`, text found in the application or its draft; `area`,
 * a requested area id; `needsReview`, only drafts that need review; `flagged`, only applications
 * with a fail or unclear rule result.
 */
export function filterReview(entries, { q, area, needsReview, flagged }) {
  const text = normaliseText(q);
  return entries.filter(
    (entry) =>
      (!text || searched(entry).some((value) => value.includes(text))) &&
      (!area || requestedAreas(entry.application).includes(area)) &&
      (!needsReview || entry.draft.needs_review) &&
      (!flagged || entry.ruleChecks.some((row) => row.result !== 'pass')),
  );
}

/** Every area id the applications request, in order of the alphabet. */
export function allAreas(entries) {
  return [...new Set(entries.flatMap(({ application }) => requestedAreas(application)))].sort();
}
