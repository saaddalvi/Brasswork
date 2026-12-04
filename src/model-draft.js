import { draftRequest } from './model-prompt.js';
import { isText, itemsOf, parseReply } from './model-reply.js';
import { offlineDraft } from './offline-draft.js';
import { closedAreaQuestion } from './questions.js';
import { reviewReasons } from './review-flags.js';
import { TAGS } from './tags.js';

function allowedTags(values) {
  const named = values.map((value) => (typeof value === 'string' ? value.trim().toLowerCase() : ''));
  return TAGS.filter((tag) => named.includes(tag));
}

/** The quotes that are exactly in the field they name, and whether any other was offered. */
function checkEvidence(offered, fields) {
  const evidence = offered
    .filter((item) => isText(item?.quote) && fields.get(item.field)?.includes(item.quote))
    .map(({ field, quote }) => ({ field, quote }));
  return { evidence, dropped: evidence.length < offered.length };
}

/** The suggestions of open areas, each area once, and a question for staff about each other one. */
function checkAreas(offered, areas) {
  const suggested = new Map(); // area_id -> suggestion
  const questions = new Set();
  for (const item of offered) {
    const id = typeof item?.area_id === 'string' ? item.area_id.trim() : '';
    const area = areas.find((candidate) => candidate.area_id === id);
    if (!area) {
      // The id is not repeated: it is whatever the model wrote.
      questions.add(
        'The model suggested an area that is not on the list. Is there somewhere this applicant should be sent?',
      );
    } else if (area.status !== 'open') {
      questions.add(closedAreaQuestion('The model suggested', area));
    } else if (!suggested.has(id)) {
      suggested.set(id, { area_id: id, reason: isText(item.reason) ? item.reason.trim() : '' });
    }
  }
  return { suggested: [...suggested.values()], questions: [...questions] };
}

/** The draft made from a model's reply. Code's reasons for review come first and always stand. */
function toDraft(reply, application, config, { cut }, modelName) {
  const fields = new Map(
    [
      ['experience', application.experience],
      ['project_idea', application.project_idea],
      ['availability.notes', application.availability?.notes],
    ].filter(([, value]) => typeof value === 'string'),
  );
  const { evidence, dropped } = checkEvidence(itemsOf(reply.evidence), fields);
  const areas = checkAreas(itemsOf(reply.suggested_areas), config.areas);

  const reasons = reviewReasons(application, config.as_of);
  if (cut) reasons.push('text too long for the model to read in full');
  if (dropped) reasons.push('an evidence quote was not found in its field');
  if (reply.needs_review) {
    const given = itemsOf(reply.review_reasons).filter(isText);
    reasons.push(...(given.length > 0 ? given : ['the model asked for a person to read the original']));
  }

  return {
    application_id: application.application_id,
    tags: allowedTags(reply.tags),
    summary: reply.summary.trim(),
    suggested_areas: areas.suggested,
    evidence,
    questions_for_staff: [...itemsOf(reply.questions_for_staff).filter(isText), ...areas.questions],
    needs_review: reasons.length > 0,
    review_reasons: [...new Set(reasons)],
    drafted_by: 'llm',
    model: modelName,
  };
}

/** The offline draft, used when the model gave none. A person must then read the original. */
function fallbackDraft(application, config) {
  const draft = offlineDraft(application, config);
  return {
    ...draft,
    needs_review: true,
    review_reasons: [...draft.review_reasons, 'the model gave no usable draft'],
    drafted_by: 'offline-fallback',
  };
}

/**
 * The draft for one current application, written by the model through `client`, a `modelClient`.
 * If the model gives no usable reply, `onFailure(applicationId, reason)` is told and the offline
 * draft is returned instead. `config` is areas.json.
 */
export async function modelDraft(application, config, client, onFailure) {
  const request = draftRequest(application, config);
  let reply;
  try {
    reply = await client.ask(request.messages, parseReply);
  } catch (error) {
    onFailure(application.application_id, error.message);
    return fallbackDraft(application, config);
  }
  return toDraft(reply, application, config, request, client.model);
}
