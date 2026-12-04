import { setTimeout as sleep } from 'node:timers/promises';

// Calls to an OpenAI-compatible chat completions endpoint.

const TIMEOUT = 60_000; // milliseconds for one request, reply included
const ATTEMPTS = 3; // the first and two retries
const LONGEST_WAIT = 5 * 60_000; // asked to wait longer, such as for a daily limit, we give up
const RATE_LIMIT_WAIT = 10_000; // when rate-limited without being told how long
const ERROR_WAIT = 1_000;
// Settings that make replies steadier, which some endpoints or models refuse.
const EXTRAS = { temperature: 0, response_format: { type: 'json_object' } };

/** The milliseconds a Retry-After header asks for, given in seconds or as a date, or null. */
function retryAfter(header) {
  if (header === null) return null;
  if (/^\s*\d+(\.\d+)?\s*$/.test(header)) return Number(header) * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

class HttpError extends Error {
  constructor(response) {
    super(`HTTP ${response.status}`);
    this.status = response.status;
    this.wait = retryAfter(response.headers.get('retry-after'));
  }
}

/** The text of the model's reply to one request. */
async function send({ baseUrl, apiKey, timeoutMs = TIMEOUT }, body) {
  const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  if (!response.ok) throw new HttpError(response);
  let completion;
  try {
    completion = JSON.parse(text);
  } catch {
    throw new Error('the response is not JSON');
  }
  return completion?.choices?.[0]?.message?.content;
}

/** What went wrong, in a few words, without the key: some errors repeat the header they refused. */
function describe(error, apiKey) {
  const code = error.cause?.code;
  const said = code ? `${error.message} (${code})` : error.message;
  return said.replaceAll(apiKey, '[key]');
}

/** The reply to one attempt. If the request is refused as bad, it is sent again without the extras. */
async function attempt(settings, messages) {
  const plain = { model: settings.model, messages };
  try {
    return await send(settings, { ...plain, ...EXTRAS });
  } catch (error) {
    if (error.status !== 400 && error.status !== 422) throw error;
    return send(settings, plain);
  }
}

/**
 * A client for one model. `settings` is `{ baseUrl, model, apiKey }`, and for tests may give
 * `timeoutMs` and `wait(milliseconds)`.
 *
 * `ask(messages, parse)` returns what `parse` makes of the reply's text. A request that fails, times
 * out or gets a reply `parse` throws on is tried again, twice, waiting as instructed when told to.
 * Then it throws an Error saying what went wrong last.
 */
export function modelClient(settings) {
  const { model, apiKey, wait = sleep } = settings;

  async function ask(messages, parse) {
    for (let tried = 1; ; tried += 1) {
      try {
        return parse(await attempt(settings, messages));
      } catch (error) {
        if (error.wait > LONGEST_WAIT) { // false when no wait was given
          throw new Error(`${error.message}, asking to wait ${Math.ceil(error.wait / 1000)} s`);
        }
        if (tried === ATTEMPTS) throw new Error(describe(error, apiKey));
        const usual = error.status === 429 ? RATE_LIMIT_WAIT : ERROR_WAIT;
        await wait(error.wait ?? usual * tried);
      }
    }
  }

  return { model, ask };
}
