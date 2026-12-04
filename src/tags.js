import { matchable, wholeWords } from './free-text.js';

// The makerspace's craft tags, each with general words for the craft. Patterns are matched against
// normalised (lowercase) text, as whole words. Lookarounds drop common other senses, such as a
// "dress code" or a "steel band".
const KEYWORDS = {
  woodworking: [
    'wood(?:en|work\\w*|shop|turning|carv\\w+)?', 'carpent\\w+', 'join(?:er|ers|ery)', 'timber', 'lumber', 'plywood',
    'furniture', 'shelf', 'shelves', 'shelving', 'bookshel\\w+', 'bookcases?', 'cabinet\\w*',
    'whittl\\w+', 'birdhouses?', 'dovetails?', 'chisels?',
  ],
  electronics: [
    'electronics?', 'circuit\\w*', 'solder\\w*', 'arduino', 'raspberry pi', 'micro-?controllers?',
    'sensors?', 'wiring', 'pcbs?', 'resistors?', 'radios?', 'batter(?:y|ies)', 'motors?(?! skills?)', 'leds',
    'led (?:lamps?|lights?|strips?|matrix|displays?)', 'robot\\w*',
  ],
  '3d_printing': ['3[ -]?d[ -]?print\\w*', 'print(?:s|ed|ing|er|ers)?', 'filament', 'cad'],
  laser_cutting: ['laser\\w*', 'engrav\\w+'],
  textiles: [
    'textiles?', 'sew(?:s|n|ed|ing)?', 'knit\\w*', 'crochet\\w*', 'embroider\\w*', 'quilt\\w*',
    'fabrics?', 'cloth(?:es|ing)?', 'garments?', 'costumes?', 'dressmak\\w+', 'tailor\\w*',
    'weaving', 'looms?', 'upholster\\w+', 'yarn', '(?:sewing|dress) patterns?', 'pattern[ -](?:cutting|making)',
  ],
  metalwork: [
    'metal(?:work\\w*| ?shop)', '(?<!heavy )metals?', 'weld\\w*', 'forg(?:e|ed|ing)', '(?:black|silver|gold|copper|tin)smith\\w*',
    'steel(?! (?:band|drum|pan))', 'alumini?um', 'braz(?:e|ed|ing)', 'machinist', 'lathes?',
    // "a fitter" is a trade; "get fitter" is not.
    '(?<=\\b(?:a|as|pipe|machine|retired|trained) )fitter',
    '(?:metal )?fabricat(?:or|ion (?:shop|workshop))',
    'knife', 'knives',
  ],
  software: [
    'software', '(?<!(?:dress|post|zip|area) )code[ds]?', 'coding', 'programm(?:er|ers|ed|ing)', 'python', 'javascript',
    'scripts?', 'firmware', 'developer', 'apps?', 'websites?',
  ],
  repair: [
    'repair\\w*', 'fix(?:es|ing)?', 'fixed(?= (?:a|an|the|my|our|their|his|her|some) )', 'mend\\w*',
    'restor(?:e|es|ed|ing|ation)', 'broken',
  ],
};

export const TAGS = Object.keys(KEYWORDS);

const PATTERNS = TAGS.map((tag) => [tag, wholeWords(KEYWORDS[tag])]);

// Simple negation, tested on the words before a keyword: "do not want ... welding", "hate sewing",
// "not into knitting", "no welding or soldering". Having no experience of a craft is not refusing it,
// so a bare "no" counts only right before the keyword.
const REFUSAL = new RegExp(
  "(?:\\b(?:don't|dont|do not|not|never)(?: really| ever)? " +
    '(?:want\\w*|like|enjoy|interested|planning|looking|doing|do)\\b' +
    // The earlier items of a list, "to weld or solder or ...", then a few more words.
    '(?:(?: [^ ]+){1,2} (?:or|nor))*(?: [^ ]+){0,4}' +
    "|\\b(?:no interest in|hate|dislike|avoid|can't stand|cannot stand|anything except" +
    '|not (?:really )?(?:into|keen on|a fan of))(?:(?: [^ ]+){1,2} (?:or|nor))*(?: [^ ]+){0,3}' +
    '|\\b(?:no|not|never|without)(?: any| more)?(?: [^ ]+ (?:or|nor))?) $',
);

// A comma between the items of a list that ends in "or" or "nor", as in "weld, solder or sew". Items
// are one or two words, and a word that starts a new statement is not an item.
const ITEM = '(?!(?:i|we|but|only|just|and|so) )[^ ,]+';
const LIST_COMMA = new RegExp(
  `,(?= (?:${ITEM}(?: ${ITEM})?, )*${ITEM}(?: ${ITEM})? (?:or|nor) )`,
  'g',
);

const LONGEST_QUOTE = 200; // characters

/**
 * The sentences of a text, each an exact substring of it. A very long one is cut between words into
 * pieces, so that every part is still read.
 */
function sentences(text) {
  const piece = new RegExp(`\\S.{0,${LONGEST_QUOTE - 1}}(?!\\S)|\\S+`, 'g');
  return (text.match(/[^.!?।\n]+[.!?।]*/g) ?? []).flatMap((sentence) => sentence.match(piece) ?? []);
}

/** Whether a normalised sentence mentions the keyword without refusing it. */
function mentions(sentence, pattern) {
  const clauses = sentence
    .replace(/\b(anything|everything) but\b/g, '$1 except')
    .replace(LIST_COMMA, ' or')
    .split(/[,;:]| but | instead | so | because /);
  return clauses.some((clause) =>
    [...clause.matchAll(pattern)].some((match) => !REFUSAL.test(clause.slice(0, match.index))),
  );
}

/** The tags whose keywords a short text, such as an area's name, mentions. */
export function tagsIn(text) {
  const normalised = matchable(text);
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
