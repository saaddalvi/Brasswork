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
 * `url` is fetched, the previous reply stays.
 */
export function useApi(url) {
  const [reply, setReply] = useState({});
  useEffect(() => {
    const request = new AbortController();
    get(url, request.signal).then(
      (data) => request.signal.aborted || setReply({ data }),
      (error) => request.signal.aborted || setReply({ error: error.message }),
    );
    return () => request.abort(); // so that a late reply cannot replace a newer one
  }, [url]);
  return reply;
}
