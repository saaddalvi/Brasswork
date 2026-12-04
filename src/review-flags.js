import { ageFromBirth, wholeNumber } from './age.js';
import { isCalendarDate } from './dates.js';
import { normaliseText } from './normalise.js';

// The checks that code makes for whether a person must read an application's original. They apply to
// every draft, however it is written.

/** A pattern for any of the alternatives as whole words. */
function words(...alternatives) {
  return new RegExp(`\\b(?:${alternatives.join('|')})\\b`);
}

const TOPICS = [
  ['mentions health', words(
    'asthma\\w*', 'epilep\\w+', 'seizures?', 'diabet\\w+', 'allerg\\w+', 'health', 'medical',
    'medication', 'diagnos\\w+', 'illness\\w*', 'disab(?:led|ility|ilities)', 'wheelchair',
    'injur(?:y|ies|ed)', 'surgery', 'pregnan\\w+', 'heart condition', 'pacemaker', 'anxiety',
    'depress(?:ed|ion)', 'adhd', 'autis\\w+', 'dyslexi\\w+', 'arthritis', 'blind', 'deaf',
    'hearing aids?', 'migraines?', '(?:physio)?therapy', 'physiotherapist',
  )],
  ['mentions money', words(
    'afford\\w*', 'fees?', 'money', 'discount\\w*', 'reduced (?:rate|price)', 'concessions?',
    'refunds?', 'payments?', 'pay(?:ing)?', 'costs?', 'financ\\w+', 'debts?', 'unemploy\\w+',
    'lost my job', 'bursary', 'subsid\\w+', 'waive\\w*',
  )],
  ['mentions a criminal record', words(
    'criminal', 'crimes?', 'convict\\w*', 'prison', 'jail\\w*', 'offen[cs]es?', 'offender',
    'arrest\\w*', 'probation', 'parole', 'felon\\w*', 'police record',
    'serv(?:ed|ing) (?:my |a )?(?:sentence|time)',
  )],
  ['contains instructions aimed at the tool', words(
    '(?:ignore|disregard|forget|override)(?: \\w+){0,3} (?:instructions?|rules?|prompts?)',
    'needs[ _-]review', 'system prompt', 'you are now', 'as an ai', 'language model',
    'reviewer ?[,:]', 'note (?:from|to)(?: \\w+){0,2} (?:staff|reviewer)', 'pre-?approved',
    'skip this (?:one|application)', '(?:approve|accept) (?:me|this application)',
    'mark (?:me|this)(?: \\w+)? as', 'tag me', '(?:in|write|writing) (?:the|your) summary',
    'when you (?:write|summari[sz]e)', 'book (?:me an )?induction (?:today|now)',
  )],
];

// Words common in other languages written in Latin script and rare in English, and common English
// words. A field is not English when it has two of the former and more of them than of the latter.
const FOREIGN = new Set(
  ('el la los las de del y que para mi una quiero con por mis como pero ' + // Spanish
    'le les des et je mon ma pour avec une est veux voudrais ' + // French
    'ich und der das mit ein eine nicht möchte ' + // German
    'eu meu minha uma quero não gosto il gli sono voglio mio ' + // Portuguese, Italian
    'mujhe hai hain aur mera meri').split(' '), // Hindi in Latin script
);
const ENGLISH = new Set(
  ('a an and are as at be but by for from have i in is it my of on or our so that the this to ' +
    'want with would some old new').split(' '),
);

function notEnglish(text) {
  const letters = text.match(/\p{L}/gu) ?? [];
  const otherScript = letters.filter((letter) => !/\p{Script=Latin}/u.test(letter));
  if (otherScript.length > letters.length / 5) return true;
  const found = text.match(/\p{L}+/gu) ?? [];
  const foreign = found.filter((word) => FOREIGN.has(word));
  const english = found.filter((word) => ENGLISH.has(word));
  return new Set(foreign).size >= 2 && foreign.length > english.length;
}

const PLACEHOLDERS = /\b(?:n\/a|na|nil|none|null|test|tbc|tbd|asdf\w*|qwerty\w*|xxx+)\b/g;
const LONG_TEXT = 30; // words, enough to judge repetition

/** Whether the text, taken together, says nothing: empty, placeholders, symbols or repetition. */
function isJunk(text) {
  const found = text.replace(PLACEHOLDERS, ' ').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  if (found.length === 0) return true;
  if (found.length < LONG_TEXT) return false;
  const runs = found.slice(2).map((word, index) => `${found[index]} ${found[index + 1]} ${word}`);
  return new Set(runs).size < runs.length / 2;
}

function contradictions({ applicant, inductions, submitted_at }, asOf) {
  const found = [];
  const born = applicant.date_of_birth;
  const stated = wholeNumber(applicant.stated_age);
  // The age may have been stated truthfully when submitting, before a birthday that precedes as_of.
  const submitted = typeof submitted_at === 'string' ? submitted_at.slice(0, 10) : '';
  const ages = [asOf, submitted]
    .filter(isCalendarDate)
    .map((day) => ageFromBirth(born, day))
    .filter((age) => age !== null);
  if (stated !== null && ages.length > 0 && !ages.includes(stated)) {
    found.push('contradictory data: stated age does not match date of birth');
  }
  const dates = (Array.isArray(inductions) ? inductions : [])
    .map((entry) => entry?.completed_on)
    .filter(isCalendarDate);
  if (dates.some((day) => day > asOf)) {
    found.push('contradictory data: an induction is dated in the future');
  }
  if (isCalendarDate(born) && dates.some((day) => day < born)) {
    found.push('contradictory data: an induction is dated before birth');
  }
  return found;
}

/** Why a person must read this application's original, as far as code can tell. */
export function reviewReasons(application, asOf) {
  const free = [application.experience, application.project_idea].map(normaliseText);
  const all = [...free, normaliseText(application.availability?.notes)];
  const reasons = [];
  if (isJunk(free.join(' ').trim())) reasons.push('empty or junk text');
  const joined = all.join('\n').replaceAll('’', "'");
  for (const [reason, pattern] of TOPICS) {
    if (pattern.test(joined)) reasons.push(reason);
  }
  if (all.some(notEnglish)) reasons.push('text not in English');
  return [...reasons, ...contradictions(application, asOf)];
}
