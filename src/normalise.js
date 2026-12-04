const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/**
 * The comparable form of a typed value: NFKC, no invisible characters, lowercase, single spaces.
 * Anything that is not text becomes ''.
 */
export function normaliseText(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').replace(INVISIBLE, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** A phone value as comparable text. A number typed without quotes counts as text. */
export function phoneText(value) {
  return typeof value === 'number' ? String(value) : normaliseText(value);
}

/** The last 10 digits of a phone number. */
export function normalisePhone(value) {
  return phoneText(value).replace(/\D/g, '').slice(-10);
}
