import { normaliseText } from './normalise.js';

// The makerspace's craft tags, each with general words for the craft. Patterns are matched against
// normalised (lowercase) text, as whole words.
const KEYWORDS = {
  woodworking: [
    'wood(?:en|work\\w*|shop|turning)?', 'carpent\\w+', 'joinery', 'timber', 'lumber', 'plywood',
    'furniture', 'shelf', 'shelves', 'shelving', 'bookshel\\w+', 'bookcases?', 'cabinet\\w*',
    'whittl\\w+', 'birdhouses?', 'dovetails?', 'chisels?',
  ],
  electronics: [
    'electronics?', 'circuit\\w*', 'solder\\w*', 'arduino', 'raspberry pi', 'micro-?controllers?',
    'sensors?', 'wiring', 'pcbs?', 'resistors?', 'radios?', 'batter(?:y|ies)', 'motors?', 'leds',
    'led (?:lamps?|lights?|strips?|matrix|displays?)', 'robot\\w*',
  ],
  '3d_printing': ['3[ -]?d[ -]?print\\w*', 'print(?:s|ed|ing|er|ers)?', 'filament', 'cad'],
  laser_cutting: ['laser\\w*', 'engrav\\w+'],
  textiles: [
    'textiles?', 'sew(?:s|n|ed|ing)?', 'knit\\w*', 'crochet\\w*', 'embroider\\w*', 'quilt\\w*',
    'fabrics?', 'cloth(?:es|ing)?', 'costumes?', 'tote bags?', 'dressmak\\w+', 'tailor\\w*',
    'weaving', 'looms?', 'upholster\\w+', 'yarn', 'jackets?', 'pattern cutting',
  ],
  metalwork: [
    'metal(?:s|work\\w*| ?shop)?', 'weld\\w*', 'forg(?:e|ed|ing)', 'blacksmith\\w*', 'steel',
    'alumini?um', 'braz(?:e|ed|ing)', 'machinist', 'lathes?', 'fabrication shop', 'fitter',
    'knife', 'knives',
  ],
  software: [
    'software', 'code[ds]?', 'coding', 'programm(?:er|ers|ed|ing)', 'python', 'javascript',
    'scripts?', 'firmware', 'developer', 'apps?', 'websites?', 'dashboards?',
  ],
  repair: [
    'repair\\w*', 'fix(?:es|ed|ing)?', 'mend\\w*', 'restor(?:e|es|ed|ing|ation)', 'broken',
  ],
};

export const TAGS = Object.keys(KEYWORDS);

const PATTERNS = TAGS.map((tag) => [
  tag,
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${KEYWORDS[tag].join('|')})(?![\\p{L}\\p{N}])`, 'gu'),
]);

// Simple negation: "do not want ... welding", "not interested in welding", "no welding". Having no
// experience of a craft is not refusing it, so a bare "no" counts only right before the keyword.
const REFUSAL = new RegExp(
  "(?:\\b(?:don't|dont|do not|not|never)(?: really| ever)? " +
    '(?:want\\w*|like|enjoy|interested|planning|looking|doing|do)\\b(?: [^ ]+){0,4}' +
    '|\\bno interest in(?: [^ ]+){0,3}' +
    '|\\b(?:no|not|without)(?: any| more)?) $',
);

const LONGEST_QUOTE = 200; // characters

/** The sentences of a text, each an exact substring of it, cut if very long. */
function sentences(text) {
  return (text.match(/[^.!?।\n]+[.!?।]*/g) ?? [])
    .map((sentence) => sentence.trim().slice(0, LONGEST_QUOTE).trim())
    .filter(Boolean);
}

/** Whether a normalised sentence mentions the keyword without refusing it. */
function mentions(sentence, pattern) {
  const clauses = sentence.replaceAll('’', "'").split(/[,;:]| but | instead /);
  return clauses.some((clause) =>
    [...clause.matchAll(pattern)].some((match) => !REFUSAL.test(clause.slice(0, match.index))),
  );
}

/** The tags whose keywords a short text, such as an area's name, mentions. */
export function tagsIn(text) {
  const normalised = normaliseText(text);
  return PATTERNS.filter(([, pattern]) => mentions(normalised, pattern)).map(([tag]) => tag);
}

/**
 * The tags found in the named text fields, in the order of `TAGS`, each with the first sentence
 * that mentions it as `{ tag, field, quote }`. `fields` maps a field name to its text.
 */
export function findTags(fields) {
  const quotes = Object.entries(fields).flatMap(([field, text]) =>
    sentences(text).map((quote) => ({ field, quote, tags: tagsIn(quote) })),
  );
  return TAGS.flatMap((tag) => {
    const found = quotes.find((candidate) => candidate.tags.includes(tag));
    return found ? [{ tag, field: found.field, quote: found.quote }] : [];
  });
}
