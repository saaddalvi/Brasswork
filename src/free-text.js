import { normaliseText } from './normalise.js';

// Helpers for the applicant's free text, shared by the tagging and the review checks.

// Characters of one field that are read. Matching patterns against a far longer text can exhaust
// memory and stop the run, so the rest is left to a person.
const LONGEST_TEXT = 100_000;

export function isTooLong(value) {
  return typeof value === 'string' && value.length > LONGEST_TEXT;
}

/** The part of a field's text that is read, or '' if the value is not text. */
export function textOf(value) {
  return typeof value === 'string' ? value.slice(0, LONGEST_TEXT) : '';
}

/** Normalised text with curly apostrophes made straight, ready for matching words. */
export function matchable(text) {
  return normaliseText(text).replaceAll('’', "'");
}

/** A pattern, matching everywhere, for any of the alternatives as whole words. */
export function wholeWords(alternatives) {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'gu');
}
