// Contact details typed inside free text are replaced before the text leaves this computer.

// Before the "@", anything but spaces and the punctuation that surrounds an address in a sentence, so
// that an apostrophe or other unusual character does not leave the start of an address behind. It is
// matched only from its start, so a long run of such characters is scanned once.
const LOCAL = '[^\\s@＠<>()\\[\\],;:"]';
const LABEL = '[\\p{L}\\p{M}\\p{N}-]+';
const EMAIL = new RegExp(`(?<!${LOCAL})${LOCAL}+[@＠]${LABEL}(?:\\.${LABEL})+`, 'gu');

// Seven or more digits, in any script, with at most six separating characters between one and the
// next: spaces, dashes, dots, slashes, brackets or invisible characters. An opening "+" or bracket is
// masked with them. This also takes some other long numbers, such as a date, which is the safer error.
const BETWEEN = '[\\s\\p{Pd}\\p{Cf}./()]{0,6}';
const PHONE = new RegExp(`[+(]{0,2}\\p{Nd}(?:${BETWEEN}\\p{Nd}){6,}`, 'gu');

/** The text with email addresses and phone numbers replaced by "[email]" and "[phone]". */
export function maskContacts(text) {
  return text.replace(EMAIL, '[email]').replace(PHONE, '[phone]');
}
