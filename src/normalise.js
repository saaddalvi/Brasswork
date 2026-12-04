const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/**
 * The comparable form of a typed value: NFKC, no invisible characters, lowercase, single spaces.
 * Anything that is not text becomes ''.
 */
export function normaliseText(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').replace(INVISIBLE, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** The last 10 digits of a phone number, whether it was typed as text or a number. */
export function normalisePhone(value) {
  const text = typeof value === 'number' ? String(value) : normaliseText(value);
  return text.replace(/\D/g, '').slice(-10);
}
