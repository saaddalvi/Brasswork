import { isCalendarDate } from './dates.js';
import { normaliseText } from './normalise.js';
import { result } from './result.js';

/** Completed years from the date of birth to `asOf`, or null if the date of birth is unusable. */
function ageFromBirth(dateOfBirth, asOf) {
  if (!isCalendarDate(dateOfBirth) || dateOfBirth > asOf) return null;
  const years = Number(asOf.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  const beforeBirthday = asOf.slice(5) < dateOfBirth.slice(5); // compares MM-DD
  return beforeBirthday ? years - 1 : years;
}

/** The stated age as a whole number, or null if none was usably given. */
function statedAge(value) {
  const text = typeof value === 'number' ? String(value) : normaliseText(value);
  return /^\d+$/.test(text) ? Number(text) : null;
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

  const guardianNamed = normaliseText(guardian?.name) !== '';
  const fromBirth = judge(age, area, guardianNamed);
  const stated = statedAge(applicant.stated_age);
  if (stated === null || stated === age) return fromBirth;

  if (judge(stated, area, guardianNamed).result !== fromBirth.result) {
    return result('unclear', `date of birth gives age ${age} but stated age is ${stated}`);
  }
  const note = `stated age ${stated} disagrees with date of birth but gives the same result`;
  return result(fromBirth.result, `${fromBirth.detail}; ${note}`);
}
