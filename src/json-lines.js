/** The values on the lines of a .jsonl file's text. */
export function jsonLines(text) {
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
}
