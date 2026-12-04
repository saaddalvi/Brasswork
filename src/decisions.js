import { toCsv } from './csv.js';
import { normaliseText } from './normalise.js';

const DECISIONS = ['book_induction', 'ask_for_information', 'decline'];

/** Whether there is nothing to read: not text, or only spaces and invisible characters. */
const isBlank = (value) => normaliseText(value) === '';

const checkKey = (row) => JSON.stringify([row?.area_id, row?.check]);

/** Whether the form showed every one of the failed checks. `seen` is what it says it showed. */
function wereShown(failed, seen) {
  const shown = new Set(Array.isArray(seen) ? seen.map(checkKey) : []);
  return failed.every((row) => shown.has(checkKey(row)));
}

/** What is wrong with the fields of a decision, as a message for staff, or undefined. */
function problemWithFields({ decision, reviewer, reason, note }) {
  if (!DECISIONS.includes(decision)) {
    return 'Choose a decision: book an induction, ask for more information, or decline.';
  }
  for (const [name, value] of Object.entries({ reason, note })) {
    if (value !== undefined && typeof value !== 'string') return `The ${name} must be text.`;
  }
  if (isBlank(reviewer)) return 'Give your name as the reviewer.';
  if (decision === 'decline' && isBlank(reason)) return 'Give a reason for declining.';
}

/**
 * Why the decision the form sent may not be recorded, as `{ status, error }` with the HTTP status to
 * refuse it with, or undefined if it may. `ruleChecks` are the application's current rule results.
 */
export function refusalOf(sent, ruleChecks) {
  const problem = problemWithFields(sent);
  if (problem) return { status: 400, error: problem };
  if (sent.decision !== 'book_induction') return;
  const failed = ruleChecks.filter((row) => row.result === 'fail');
  if (failed.length === 0) return;
  if (!wereShown(failed, sent.seen_failures)) {
    const error = 'Read every failed check before booking over it.';
    return { status: 409, error, failed_checks: failed };
  }
  if (isBlank(sent.note)) return { status: 400, error: 'Booking over a failed check needs a note.' };
}

/**
 * Each application's decision state: the decision in the latest entry recorded for it, or
 * `undecided`. `entries` are the whole history, oldest first.
 */
export function decisionStates(entries) {
  const latest = new Map(entries.map((entry) => [entry.application_id, entry.decision]));
  return (applicationId) => latest.get(applicationId) ?? 'undecided';
}

/** The entry to add to the history for a decision with nothing wrong with it. */
export function newEntry(application_id, { decision, reviewer, reason, note }, decidedAt) {
  const kept = (value = '') => value.trim();
  return {
    application_id,
    decided_at: decidedAt.toISOString(),
    reviewer: kept(reviewer),
    decision,
    reason: kept(reason),
    note: kept(note),
  };
}

const EXPORT_COLUMNS = [
  'application_id',
  'decided_at',
  'reviewer',
  'decision',
  'reason',
  'note',
  'is_latest',
];

// What a spreadsheet may take for the start of a formula, in plain or full-width form, also behind
// characters that cannot be seen.
const FORMULA_START = /^[\p{Cf}\s]*[=+\-@\t\r\n＝＋－＠]/u;

/** A field a spreadsheet shows as text: an apostrophe goes before what could be a formula. */
const asText = (value) => (FORMULA_START.test(value) ? `'${value}` : value);

/**
 * decisions.csv: the whole history, oldest first. `is_latest` marks the latest entry of each
 * application id. `entries` are the whole history, oldest first.
 */
export function decisionsCsv(entries) {
  const latest = new Map(entries.map((entry) => [entry.application_id, entry]));
  const rows = entries.map((entry) => {
    const row = { ...entry, is_latest: String(latest.get(entry.application_id) === entry) };
    return Object.fromEntries(EXPORT_COLUMNS.map((column) => [column, asText(row[column])]));
  });
  return toCsv(EXPORT_COLUMNS, rows);
}
