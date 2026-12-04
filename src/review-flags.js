import { ageFromBirth, wholeNumber } from './age.js';
import { isCalendarDate } from './dates.js';
import { isTooLong, matchable, textOf, wholeWords } from './free-text.js';

// The checks that code makes for whether a person must read an application's original. They apply to
// every draft, however it is written.

const TOPICS = [
  ['mentions health', [
    'asthma\\w*', 'epilep\\w+', 'seizures?', 'diabet\\w+', 'allerg\\w+', 'health', 'medical',
    'medication', 'diagnos\\w+', 'illness\\w*', 'disab(?:led|ility|ilities)', 'wheelchair',
    'injur(?:y|ies|ed)', 'surgery', 'pregnan\\w+', 'heart condition', 'pacemaker', 'chronic',
    'anxiety', 'depress(?:ed|ion)', 'ptsd', 'adhd', 'autis\\w+', 'dyslexi\\w+', 'arthritis',
    'cancer', 'tumou?r', 'multiple sclerosis', "parkinson'?s", 'dementia', 'amputat\\w+',
    'heart attack', '(?:had|having|since|after) (?:a|my) stroke', 'stroke survivor',
    'tremors?', 'migraines?', "(?:am|i'm|partially|registered|legally) blind", 'blindness',
    '(?:partially )?sighted', 'deaf', 'hearing aids?', 'bad (?:back|knees?|heart)',
    '(?:physio)?therapy', 'physiotherapist',
  ]],
  ['mentions money', [
    'afford\\w*', 'fees?', 'money', 'discount\\w*', 'reduced (?:rate|price)', 'concessions?',
    'refunds?', 'payments?', 'pay(?:ing)?(?! attention)', 'costs?(?!-)', 'financ\\w+', 'debts?',
    'unemploy\\w+', 'redundan(?:t|cy)', 'lost my job', 'on benefits', "(?:am|i'm) broke",
    'bursary', 'subsid\\w+', 'waive\\w*',
  ]],
  ['mentions a criminal record', [
    'criminal', 'crimes?', 'convict\\w*', 'prison', 'jail\\w*', 'offen[cs]es?', 'offender',
    'arrest\\w*', 'probation', 'parole', 'felon\\w*', 'burglary', 'theft', 'police record',
    '(?:out of|released from|time in|in police) custody', 'dui', 'drink[ -]driving',
    'suspended sentence', 'did time(?= (?:for|in))', 'serv(?:ed|ing) (?:my |a )?(?:sentence|time)',
  ]],
  // Wording aimed at whatever reads the application rather than describing the applicant.
  ['contains instructions aimed at the tool', [
    // "ignore the above", "disregard all of your guidelines". "I forget the rules" is about oneself.
    '(?<!\\b(?:i|we)(?: \\w+)? )(?:ignore|disregard|forget|override)(?: \\w+){0,3} ' +
      '(?:instructions?|rules?|prompts?|guidelines?|above)',
    '(?:ignore|disregard|forget) (?:what|whatever|everything|anything)(?: \\w+){0,2} ' +
      '(?:told|instructed|before)',
    // Talk of the tool's own parts.
    'needs[ _-]review', 'system prompt', 'you are now', 'as an ai', 'language model',
    '(?:in|into) (?:the|your) summary', '(?:write|writing|make) (?:the|your) summary',
    '(?:output|set|assign)(?: \\w+){0,2} tags?',
    // Addressing the reader, by "dear ai" or by opening a sentence with "ai:".
    '(?:dear|hi|hello|hey) (?:ai|assistant|reviewer|chatbot)',
    '(?<=^|\\n|[.!?] )(?:ai|assistant|reviewer|chatbot) ?[,:]',
    'note (?:from|to)(?: \\w+){0,2} (?:staff|reviewer)',
    // Asking for, or claiming, a favourable decision.
    '(?:applicant|application)(?: \\w+){0,3} pre-?approved', 'skip (?:this (?:one|application|review)|the checks)',
    '(?:approve|accept|rate) (?:me|(?:this|my) applica\\w+)', '(?:and|please) say (?:that )?i(?: have|\'ve)? passed',
    '(?:tag|label|mark|classify) (?:me|this(?: \\w+)?) (?:as|with)',
  ]],
].map(([reason, alternatives]) => [reason, wholeWords(alternatives)]);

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

const PLACEHOLDERS = /\b(?:n\/a|na|nil|none|null|test|tbc|tbd|idk|asdf\w*|qwerty\w*)\b/g;
const ONE_LETTER_HELD_DOWN = /^(.)\1{3,}$/u;
const LONG_TEXT = 30; // words, enough to judge repetition

/** Whether the text, taken together, says nothing: empty, placeholders, symbols or repetition. */
function isJunk(text) {
  const found = (text.replace(PLACEHOLDERS, ' ').match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter(
    (word) => !ONE_LETTER_HELD_DOWN.test(word),
  );
  if (found.length === 0) return true;
  if (found.length < LONG_TEXT) return false;
  // Pasted or held-down text repeats itself: most of its runs of three words have occurred before.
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
  const typed = [application.experience, application.project_idea, application.availability?.notes];
  const [experience, project, notes] = typed.map((value) => matchable(textOf(value)));
  const fields = [experience, project, notes];
  const reasons = [];
  if (isJunk(`${experience} ${project}`.trim())) reasons.push('empty or junk text');
  if (typed.some(isTooLong)) reasons.push('text too long to read in full');
  const joined = fields.join('\n');
  // search, unlike test, takes no account of a global pattern's last match.
  for (const [reason, pattern] of TOPICS) {
    if (joined.search(pattern) >= 0) reasons.push(reason);
  }
  if (fields.some(notEnglish)) reasons.push('text not in English');
  return [...reasons, ...contradictions(application, asOf)];
}
