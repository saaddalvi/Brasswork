import { useEffect, useState } from 'react';

async function get(url, signal) {
  let response;
  try {
    response = await fetch(url, { signal });
  } catch {
    throw new Error('The app cannot be reached. Is npm start still running?');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `The app failed (HTTP ${response.status}).`);
  return body;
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
    get(url, signal).then(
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
