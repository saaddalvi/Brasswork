// Reading a model's reply. Nothing in it is trusted: each part is checked before it goes in a draft.

const THINKING = /<think>[\s\S]*?<\/think>/g; // some models show their working first

/**
 * The reply object in a model's text, which may be wrapped in a code fence or a few words. Throws if
 * there is none with tags, a summary and a needs_review of true or false.
 */
export function parseReply(text) {
  if (typeof text !== 'string') throw new Error('the reply has no text');
  const answer = text.replace(THINKING, '');
  let reply;
  try {
    reply = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1));
  } catch {
    throw new Error('the reply is not JSON');
  }
  const usable =
    Array.isArray(reply?.tags) && isText(reply.summary) && typeof reply.needs_review === 'boolean';
  if (!usable) throw new Error('the reply lacks tags, a summary or needs_review');
  return reply;
}

export function isText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * The items of a list. A model that sends one item without a list still has it checked rather than
 * silently ignored.
 */
export function itemsOf(value) {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null || value === '' ? [] : [value];
}
