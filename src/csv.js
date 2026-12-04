function escapeField(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** CSV text with a header row. `rows` are objects keyed by column name. */
export function toCsv(columns, rows) {
  const lines = [columns, ...rows.map((row) => columns.map((column) => row[column]))];
  return lines.map((values) => values.map(escapeField).join(',') + '\n').join('');
}

const UNREADABLE = 'not a complete CSV file as the pipeline writes it';

/** Where the quoted field opening at `start` closes. A doubled quote is part of the field. */
function closingQuote(text, start) {
  let quote = text.indexOf('"', start + 1);
  while (quote !== -1 && text[quote + 1] === '"') quote = text.indexOf('"', quote + 2);
  if (quote === -1) throw new Error(UNREADABLE);
  return quote;
}

/** The field starting at `start`, and where the character that ends it is. */
function readField(text, start) {
  if (text[start] === '"') {
    const quote = closingQuote(text, start);
    return { field: text.slice(start + 1, quote).replaceAll('""', '"'), end: quote + 1 };
  }
  // Searched from `lastIndex`, so no copy of the rest of the file is made.
  const ending = /[,\n]/g;
  ending.lastIndex = start;
  const end = ending.exec(text)?.index ?? text.length;
  return { field: text.slice(start, end), end };
}

/**
 * The rows of CSV text written by `toCsv`, as objects keyed by the header's column names. Throws if
 * the text is empty or stops before the end of a row.
 */
export function fromCsv(text) {
  const rows = [];
  let row = [];
  let start = 0;
  while (start < text.length) {
    const { field, end } = readField(text, start);
    row.push(field);
    if (text[end] === '\n') {
      rows.push(row);
      row = [];
    } else if (text[end] !== ',') {
      throw new Error(UNREADABLE);
    }
    start = end + 1;
  }
  const [columns, ...records] = rows;
  if (!columns || row.length > 0 || records.some((values) => values.length !== columns.length)) {
    throw new Error(UNREADABLE);
  }
  return records.map((values) =>
    Object.fromEntries(columns.map((column, index) => [column, values[index]])),
  );
}
