import { isCalendarDate } from './dates.js';
import { normaliseText, scalarText } from './normalise.js';
import { result } from './result.js';

const OLDEST = 120; // an age above this means a mistyped date of birth
const NOT_A_NAME = new Set(['n/a', 'na', 'nil', 'none', 'null', 'unknown']);

/** Completed years from the date of birth to `asOf`, or null if the date of birth is unusable. */
export function ageFromBirth(dateOfBirth, asOf) {
  if (!isCalendarDate(dateOfBirth) || dateOfBirth > asOf) return null;
  const years = Number(asOf.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  const beforeBirthday = asOf.slice(5) < dateOfBirth.slice(5); // compares MM-DD
  const age = beforeBirthday ? years - 1 : years;
  return age <= OLDEST ? age : null;
}

function isGiven(value) {
  return value !== undefined && value !== null && value !== '';
}

/** The stated age as a whole number, or null if it cannot be read as one. */
export function wholeNumber(value) {
  const text = scalarText(value);
  return /^\d+$/.test(text) ? Number(text) : null;
}

/** Whether the value names someone: it has a letter and is not a placeholder such as "none". */
function isName(value) {
  const name = normaliseText(value);
  return /\p{L}/u.test(name) && !NOT_A_NAME.has(name);
}

function judge(age, area, guardianNamed) {
  if (age < area.min_age) return result('fail', `age ${age} is under the minimum of ${area.min_age}`);
  if (age >= area.guardian_below) return result('pass', `age ${age}`);
  if (guardianNamed) return result('pass', `age ${age} with a named guardian`);
  return result('fail', `age ${age} is under ${area.guardian_below} and no guardian is named; ask for one`);
}

export function checkAge({ applicant, guardian }, area, asOf) {
  const age = ageFromBirth(applicant.date_of_birth, asOf);
  if (age === null) return result('unclear', 'date of birth is missing or invalid');

  const guardianNamed = isName(guardian?.name);
  const fromBirth = judge(age, area, guardianNamed);
  const withNote = (note) => result(fromBirth.result, `${fromBirth.detail}; ${note}`);
  if (!isGiven(applicant.stated_age)) return fromBirth;

  const stated = wholeNumber(applicant.stated_age);
  if (stated === null) return withNote('stated age cannot be read');
  if (stated === age) return fromBirth;

  if (judge(stated, area, guardianNamed).result !== fromBirth.result) {
    return result('unclear', `date of birth gives age ${age} but stated age is ${stated}`);
  }
  return withNote(`stated age ${stated} disagrees with date of birth but gives the same result`);
}
