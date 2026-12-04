import { createServer } from 'node:http';
import express from 'express';
import { OutputError, allAreas, detailOf, filterReview, readReview, summaryOf } from './review-data.js';

const HOST = '127.0.0.1'; // this computer only: the output holds applicants' personal details
const LOCAL_NAMES = [HOST, 'localhost'];
// Ids, areas and searches are typed text sent in the address, which Node otherwise cuts off at 16 KB.
const LONGEST_HEADERS = 1024 * 1024; // bytes

/**
 * Refuses a request made under another host name, which is how a web page elsewhere could read the
 * replies, and keeps the page from loading or running anything from elsewhere.
 */
function localOnly(request, response, next) {
  if (!LOCAL_NAMES.includes(request.hostname)) {
    return response.status(403).json({ error: 'This app answers only to localhost.' });
  }
  response.set({
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
  });
  next();
}

function listApplications(entries, { q, area, needs_review, fail_or_unclear }) {
  const filters = {
    q,
    area,
    needsReview: needs_review === 'true',
    failOrUnclear: fail_or_unclear === 'true',
  };
  return {
    total: entries.length,
    areas: allAreas(entries),
    applications: filterReview(entries, filters).map(summaryOf),
  };
}

function reviewApi(outputDir) {
  const api = express.Router();
  api.use((request, response, next) => {
    response.set('Cache-Control', 'no-store'); // a rerun must show, and no copy should be kept
    next();
  });
  api.get('/applications', (request, response) => {
    response.json(listApplications(readReview(outputDir), request.query));
  });
  // The id is a query parameter because it is typed text, which may hold slashes or dots.
  api.get('/application', (request, response) => {
    const entry = readReview(outputDir).find(({ id }) => id === request.query.id);
    if (!entry) return response.status(404).json({ error: 'There is no such current application.' });
    response.json(detailOf(entry));
  });
  api.use((error, request, response, next) => {
    if (!(error instanceof OutputError)) return next(error);
    response.status(503).json({ error: error.message });
  });
  return api;
}

/**
 * The review app: the API over the pipeline's output in `outputDir`, which it only reads, and the
 * built web app in `webDir`, if given.
 */
export function createApp({ outputDir, webDir }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(localOnly);
  app.use('/api', reviewApi(outputDir));
  if (webDir) app.use(express.static(webDir));
  return app;
}

/** Serves the app on `port` of this computer only. Resolves to the listening server. */
export function startServer({ port, ...options }) {
  const server = createServer({ maxHeaderSize: LONGEST_HEADERS }, createApp(options));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
