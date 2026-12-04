import { isDeepStrictEqual } from 'node:util';
import { normaliseText, scalarText } from './normalise.js';

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseLine(line) {
  if (line.trim() === '') return { reason: 'blank line' };
  let value;
  try {
    value = JSON.parse(line);
  } catch {
    return { reason: 'not valid JSON' };
  }
  return isObject(value) ? { value } : { reason: 'not a JSON object' };
}

function hasContact({ email, phone }) {
  return normaliseText(email) !== '' || scalarText(phone) !== '';
}

function missingFields(application) {
  const applicant = isObject(application.applicant) ? application.applicant : {};
  const areas = application.requested_areas;
  const missing = [];
  if (!normaliseText(application.application_id)) missing.push('missing application_id');
  if (!normaliseText(applicant.name)) missing.push('missing applicant name');
  if (!hasContact(applicant)) missing.push('missing email and phone');
  if (!Array.isArray(areas) || !areas.some((area) => normaliseText(area))) {
    missing.push('missing requested areas');
  }
  return missing;
}

function compareContent(first, repeat) {
  try {
    return isDeepStrictEqual(first, repeat) ? 'identical content' : 'different content';
  } catch (error) {
    if (error instanceof RangeError) return 'too deeply nested to compare'; // stack overflow
    throw error;
  }
}

/**
 * Splits the input text into usable applications and rejected lines. `lineOf` maps each usable
 * application to the text it was read from.
 */
export function readApplications(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();

  const firstById = new Map(); // application_id -> its first usable line
  const rejected = [];
  const lineOf = new Map();
  lines.forEach((line, index) => {
    const { value, reason } = parseLine(line);
    const reject = (why) => {
      const id = typeof value?.application_id === 'string' ? value.application_id : '';
      rejected.push({ line_number: index + 1, application_id: id, reason: why });
    };
    if (reason) return reject(reason);
    const missing = missingFields(value);
    if (missing.length > 0) return reject(missing.join('; '));
    // Half a surrogate pair, which can be typed as an escape, cannot be written to the CSV files, so
    // ids are compared in the form those files hold.
    const id = value.application_id.toWellFormed();
    const first = firstById.get(id);
    if (first) {
      const comparison = compareContent(first.application, value);
      return reject(`application_id already used on line ${first.lineNumber} (${comparison})`);
    }
    firstById.set(id, { application: value, lineNumber: index + 1 });
    lineOf.set(value, line);
  });
  const applications = [...firstById.values()].map((entry) => entry.application);
  return { applications, rejected, lineOf };
}
