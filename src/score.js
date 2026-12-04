import { isFallbackDraft } from './model-draft.js';
import { TAGS } from './tags.js';

// Comparing drafts with a staff member's labels. A "result" is one attempt at one sample:
// `{ sample, draft, ms, waitedMs, failure }`, where `sample` is a line of labelled_sample.jsonl.
// Saved results hold `sample_id` in place of `sample`.

/** A fallback says nothing about the model, so it is never scored as the model's draft. */
export const isFallback = ({ draft }) => isFallbackDraft(draft);

const sameTags = ({ sample, draft }) =>
  draft.tags.length === new Set(sample.expected_tags).size &&
  draft.tags.every((tag) => sample.expected_tags.includes(tag));

const sameFlag = ({ sample, draft }) => draft.needs_review === sample.expected_needs_review;

export const isRight = (result) => sameTags(result) && sameFlag(result);

/** How often one tag was rightly given, wrongly added and missed. */
function countTag(tag, results) {
  const count = { tag, correct: 0, added: 0, missed: 0 };
  for (const { sample, draft } of results) {
    const expected = sample.expected_tags.includes(tag);
    const given = draft.tags.includes(tag);
    if (expected && given) count.correct += 1;
    else if (given) count.added += 1;
    else if (expected) count.missed += 1;
  }
  return count;
}

/** The figures for a set of results, fallbacks left out. */
export function score(all) {
  const results = all.filter((result) => !isFallback(result));
  const tags = TAGS.map((tag) => countTag(tag, results));
  const total = (key) => tags.reduce((sum, count) => sum + count[key], 0);
  const flags = { both: 0, staffOnly: 0, draftOnly: 0, neither: 0 };
  for (const { sample, draft } of results) {
    if (sample.expected_needs_review) flags[draft.needs_review ? 'both' : 'staffOnly'] += 1;
    else flags[draft.needs_review ? 'draftOnly' : 'neither'] += 1;
  }
  return {
    scored: results.length,
    tags,
    allTags: { tag: 'all tags', correct: total('correct'), added: total('added'), missed: total('missed') },
    exact: results.filter(sameTags).length,
    flagsRight: results.filter(sameFlag).length,
    flags,
  };
}
