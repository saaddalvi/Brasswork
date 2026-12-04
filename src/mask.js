// Contact details typed inside free text are replaced before the text leaves this computer.

// A part of an address is matched only from its start, so a long run of such characters is scanned once.
const CHARACTER = '[\\p{L}\\p{M}\\p{N}._%+-]';
const EMAIL = new RegExp(
  `(?<!${CHARACTER})${CHARACTER}+[@＠][\\p{L}\\p{M}\\p{N}-]+(?:\\.[\\p{L}\\p{M}\\p{N}-]+)+`,
  'gu',
);

// Seven or more digits, in any script, with at most three separators between one and the next:
// spaces, dashes, dots, slashes, brackets or invisible characters. An opening "+" or bracket is
// masked with them. This also takes some other long numbers, such as a date, which is the safer error.
const BETWEEN = '[\\s\\p{Pd}\\p{Cf}./()]{0,3}';
const PHONE = new RegExp(`[+(]{0,2}\\p{Nd}(?:${BETWEEN}\\p{Nd}){6,}`, 'gu');

/** The text with email addresses and phone numbers replaced by "[email]" and "[phone]". */
export function maskContacts(text) {
  return text.replace(EMAIL, '[email]').replace(PHONE, '[phone]');
}
