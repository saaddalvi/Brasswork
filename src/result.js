/** The outcome of one rule check: `pass`, `fail` or `unclear`, with a note for staff. */
export function result(outcome, detail) {
  return { result: outcome, detail };
}
