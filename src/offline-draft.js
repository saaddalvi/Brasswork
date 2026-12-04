import { reviewReasons } from './review-flags.js';
import { requestedAreas } from './rules.js';
import { findTags, tagsIn } from './tags.js';

/** A field's text, or '' if the value is not text. */
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

/** "a", "a and b" or "a, b and c". */
function list(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** The areas whose names mention one of the tags, split into suggestions and questions for staff. */
function fittingAreas(tags, areas) {
  const suggested = [];
  const questions = [];
  for (const area of areas) {
    const shared = tagsIn(area.name).filter((tag) => tags.includes(tag));
    if (shared.length === 0) continue;
    if (area.status === 'open') {
      suggested.push({ area_id: area.area_id, reason: `the text mentions ${list(shared)}` });
    } else {
      const until = area.closed_until ? ` until ${area.closed_until}` : '';
      questions.push(
        `The text suggests ${area.name} (${area.area_id}), which is ${area.status}${until}. ` +
          'Should the applicant be told?',
      );
    }
  }
  return { suggested, questions };
}

/** A template summary. It repeats no applicant text, not even an unknown area id. */
function summarise(tags, application, areas) {
  const requested = requestedAreas(application);
  const names = requested.flatMap((id) => areas.find((area) => area.area_id === id)?.name ?? []);
  const unknown = requested.length - names.length;
  if (unknown > 0) names.push(`${unknown} unknown area${unknown > 1 ? 's' : ''}`);
  const mentioned = tags.length > 0 ? `the text mentions ${list(tags)}` : 'no craft tags found';
  return `Offline keyword draft: ${mentioned}. Requests ${list(names)}.`;
}

/** The draft for one current application, written without a model or the network. `config` is areas.json. */
export function offlineDraft(application, config) {
  const found = findTags({
    experience: textOf(application.experience),
    project_idea: textOf(application.project_idea),
  });
  const tags = found.map(({ tag }) => tag);
  // One sentence can be the evidence for several tags; quote it once.
  const evidence = new Map(
    found.map(({ field, quote }) => [JSON.stringify([field, quote]), { field, quote }]),
  );
  const { suggested, questions } = fittingAreas(tags, config.areas);
  if (tags.length === 0) {
    questions.push('No craft was recognised in the text. What does the applicant want to make?');
  }
  const reasons = reviewReasons(application, config.as_of);
  return {
    application_id: application.application_id,
    tags,
    summary: summarise(tags, application, config.areas),
    suggested_areas: suggested,
    evidence: [...evidence.values()],
    questions_for_staff: questions,
    needs_review: reasons.length > 0,
    review_reasons: reasons,
    drafted_by: 'offline',
    model: '',
  };
}
