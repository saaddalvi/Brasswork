import { isCalendarDate } from './dates.js';
import { result } from './result.js';

/** Valid for 12 months from the day it was completed, the anniversary included. */
function stillValid(completedOn, asOf) {
  const anniversary = `${Number(completedOn.slice(0, 4)) + 1}${completedOn.slice(4)}`;
  return asOf <= anniversary; // 29 February gives a date that sorts between 28 February and 1 March
}

export function checkInduction({ inductions }, area, asOf) {
  const needed = area.induction;
  const list = inductions ?? [];
  if (!Array.isArray(list)) return result('unclear', 'the inductions list cannot be read');

  const dates = list
    .filter((entry) => typeof entry?.induction === 'string' && entry.induction.trim() === needed)
    .map((entry) => entry.completed_on);
  // An entry such as a bare string may be the needed induction, so it cannot be counted as missing.
  const unreadable = list.some((entry) => entry !== null && typeof entry !== 'object');
  if (dates.length === 0) {
    return unreadable
      ? result('unclear', 'the inductions list cannot be read')
      : result('fail', `no ${needed} on record`);
  }

  const past = dates.filter((date) => isCalendarDate(date) && date <= asOf).sort();
  const latest = past.at(-1);
  if (latest && stillValid(latest, asOf)) return result('pass', `${needed} completed ${latest}`);

  const future = dates.find((date) => isCalendarDate(date) && date > asOf);
  if (future) return result('unclear', `${needed} completion date ${future} is in the future`);
  if (past.length < dates.length) return result('unclear', `${needed} completion date cannot be read`);
  return result('fail', `${needed} completed ${latest} has expired`);
}
