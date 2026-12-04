const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/**
 * The comparable form of a typed value: NFKC, no invisible characters, lowercase, single spaces.
 * Anything that is not text becomes ''.
 */
export function normaliseText(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').replace(INVISIBLE, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Comparable text for a value that may have been typed as a number, such as a phone or an age. */
export function scalarText(value) {
  return typeof value === 'number' ? String(value) : normaliseText(value);
}

/** The last 10 digits of a phone number. */
export function normalisePhone(value) {
  return scalarText(value).replace(/\D/g, '').slice(-10);
}
