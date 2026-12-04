import { useEffect, useState } from 'react';

/** The API's reply to a request. Throws what to tell staff, with the HTTP `status` if there is one. */
async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error('The app cannot be reached. Is npm start still running?');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error ?? `The app failed (HTTP ${response.status}).`);
    throw Object.assign(error, { status: response.status });
  }
  return body;
}

export function post(url, body) {
  return request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * `{ data, error }` for the API's reply to `url`, both undefined until the first reply. While a new
 * `url` is fetched, the previous reply stays, and a failure leaves the last data in place.
 */
export function useApi(url) {
  const [reply, setReply] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    request(url, { signal }).then(
      (data) => {
        if (!signal.aborted) setReply({ data });
      },
      (error) => {
        if (!signal.aborted) setReply(({ data }) => ({ data, error: error.message }));
      },
    );
    return () => controller.abort(); // so that a late reply cannot replace a newer one
  }, [url]);
  return reply;
}
