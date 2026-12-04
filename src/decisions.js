import { toCsv } from './csv.js';
import { normaliseText } from './normalise.js';

const DECISIONS = ['book_induction', 'ask_for_information', 'decline'];

/** Whether there is nothing to read: not text, or text without a letter or a digit. */
const isBlank = (value) => !/[\p{L}\p{N}]/u.test(normaliseText(value));

// The detail is part of it: a check that now fails for another reason has not been shown.
const checkKey = (row) => JSON.stringify([row?.area_id, row?.check, row?.detail]);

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

/** The latest entry recorded for each application id. `entries` are oldest first. */
const latestEntries = (entries) => new Map(entries.map((entry) => [entry.application_id, entry]));

/**
 * Each application's decision state: the decision in the latest entry recorded for it, or
 * `undecided`. `entries` are the whole history, oldest first.
 */
export function decisionStates(entries) {
  const latest = latestEntries(entries);
  return (applicationId) => latest.get(applicationId)?.decision ?? 'undecided';
}

/** The entry to add to the history for a decision with nothing wrong with it. */
export function newEntry(application_id, { decision, reviewer, reason, note }, decidedAt) {
  const trimmed = (value = '') => value.trim();
  return {
    application_id,
    decided_at: decidedAt.toISOString(),
    reviewer: trimmed(reviewer),
    decision,
    reason: trimmed(reason),
    note: trimmed(note),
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

// Where a spreadsheet could read a formula: a field that starts with a tab or line break, and a
// formula sign, in plain or full-width form, even behind spaces or characters that cannot be seen, at
// the start of a field or after a semicolon, tab or line break, where some spreadsheets start a cell.
const FORMULA_PLACES = /^(?=[\t\r\n])|(?<=^|[;\t\r\n])(?=[\p{Cf}\p{Zs}]*[=+\-@＝＋－＠])/gu;

/** A field a spreadsheet shows as text: an apostrophe goes wherever a formula could be read. */
const guardFormulas = (value) => value.replace(FORMULA_PLACES, "'");

/**
 * decisions.csv: the whole history, oldest first. `is_latest` marks the latest entry of each
 * application id. `entries` are the whole history, oldest first.
 */
export function decisionsCsv(entries) {
  const latest = latestEntries(entries);
  const rows = entries.map((entry) => {
    const row = { ...entry, is_latest: String(latest.get(entry.application_id) === entry) };
    return Object.fromEntries(EXPORT_COLUMNS.map((column) => [column, guardFormulas(row[column])]));
  });
  return toCsv(EXPORT_COLUMNS, rows);
}
