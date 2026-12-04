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
  superseded: ['superseded.csv', fromCsv],
};

/** The output folder cannot be shown. The message says what is wrong and what to run. */
export class OutputError extends Error {
  constructor(folder, problem) {
    const command = `npm run pipeline -- --input data --output "${folder}" --offline`;
    super(
      `${problem} Write the output again with: ${command} ` +
        '(name your data folder after --input if it is another; leave out --offline to draft with a model)',
    );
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

// The CSV file cannot hold half a surrogate pair, which text typed as an escape can contain, so ids
// and areas are matched in the form the file holds.
const idText = (id) => String(id).toWellFormed();

const areasOf = (application) => [...new Set(requestedAreas(application).map(idText))];

const CHECKS_OF_OPEN_AREA = ['age', 'induction', 'availability'];

/** Whether there are rows for every check of every area the application requests. */
function hasEveryCheck(application, rows) {
  const found = new Map(rows.map((row) => [JSON.stringify([row.area_id, row.check]), row.result]));
  const resultOf = (area, check) => found.get(JSON.stringify([area, check]));
  return areasOf(application).every((area) => {
    const open = resultOf(area, 'area_open');
    if (open !== 'pass') return open !== undefined;
    return CHECKS_OF_OPEN_AREA.every((check) => resultOf(area, check) !== undefined);
  });
}

/**
 * Every current application in an output folder, in the pipeline's order, each as
 * `{ id, application, draft, ruleChecks, supersededIds }`, the last being the ids of the applications
 * it supersedes. The folder is read afresh, so a rerun shows at once.
 * Throws an `OutputError` if the folder cannot be shown.
 */
export function readReview(folder) {
  const files = readFiles(folder);
  const drafts = new Map(files.drafts.map((draft) => [idText(draft?.application_id), draft]));
  const checks = Map.groupBy(files.ruleChecks, (row) => row.application_id);
  const superseded = Map.groupBy(files.superseded, (row) => row.replaced_by);
  return files.applications.map((application) => {
    const id = idText(application?.application_id);
    const draft = drafts.get(id);
    if (!draft) throw new OutputError(folder, `drafts.jsonl in ${folder} has no draft for ${id}.`);
    const ruleChecks = checks.get(id) ?? [];
    if (!hasEveryCheck(application, ruleChecks)) {
      throw new OutputError(folder, `rule_checks.csv in ${folder} lacks rule results for ${id}.`);
    }
    const supersededIds = (superseded.get(id) ?? []).map((row) => row.application_id);
    return { id, application, draft, ruleChecks, supersededIds };
  });
}

const DEEPEST = 8; // levels of lists and objects shown; the data dictionary's fields need three

/** A copy of a typed value that can safely be sent and displayed, however deeply it is nested. */
function depthLimited(value, depth = 0) {
  if (typeof value !== 'object' || value === null) return value;
  if (depth === DEEPEST) return '(nested too deeply to show)';
  if (Array.isArray(value)) return value.map((item) => depthLimited(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, depthLimited(item, depth + 1)]),
  );
}

/** What the detail view shows of one application. */
export function detailOf({ application, draft, ruleChecks }) {
  return { application: depthLimited(application), draft, rule_checks: ruleChecks };
}

/** What the list shows of one application. */
export function summaryOf({ id, application, draft, ruleChecks, decisionState }) {
  const count = (outcome) => ruleChecks.filter((row) => row.result === outcome).length;
  return {
    application_id: id,
    name: application.applicant.name,
    requested_areas: areasOf(application),
    tags: draft.tags,
    needs_review: draft.needs_review,
    drafted_by: draft.drafted_by,
    decision_state: decisionState,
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

const SHORTEST_NUMBER = 7; // digits of a search that is compared with phone numbers

/** The digits of a search that reads as a phone number, or ''. */
function searchedNumber(text) {
  const digits = /^[\d\s()+.-]+$/.test(text) ? text.replace(/\D/g, '') : '';
  return digits.length >= SHORTEST_NUMBER ? digits : '';
}

/** Whether the application or its draft holds the text, or the phone number however spaced. */
function mentions(entry, text) {
  if (searched(entry).some((value) => value.includes(text))) return true;
  const number = searchedNumber(text);
  const phone = scalarText(entry.application.applicant.phone).replace(/\D/g, '');
  return number !== '' && phone.includes(number);
}

/**
 * The entries that pass every filter given: `q`, text found in the application or its draft; `area`,
 * a requested area id; `decision`, a decision state; `needsReview`, only drafts that need review;
 * `failOrUnclear`, only applications with a fail or unclear rule result.
 */
export function filterReview(entries, { q, area, decision, needsReview, failOrUnclear }) {
  const text = normaliseText(q);
  return entries.filter(
    (entry) =>
      (!text || mentions(entry, text)) &&
      (!area || areasOf(entry.application).includes(area)) &&
      (!decision || entry.decisionState === decision) &&
      (!needsReview || entry.draft.needs_review) &&
      (!failOrUnclear || entry.ruleChecks.some((row) => row.result !== 'pass')),
  );
}

/** Every area id the applications request, in order of the alphabet. */
export function allAreas(entries) {
  return [...new Set(entries.flatMap(({ application }) => areasOf(application)))].sort();
}
