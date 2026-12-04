import { createServer } from 'node:http';
import express from 'express';
import { openDecisionStore } from './decision-store.js';
import { decisionStates, decisionsCsv, newEntry, refusalOf } from './decisions.js';
import { OutputError, allAreas, detailOf, filterReview, readReview, summaryOf } from './review-data.js';

const HOST = '127.0.0.1'; // this computer only: the output holds applicants' personal details
const LOCAL_NAMES = [HOST, 'localhost'];
// Ids, areas and searches are typed text sent in the address, which Node otherwise cuts off at 16 KB.
const LONGEST_HEADERS = 1024 * 1024; // bytes
// A booking sends back every failed check it showed, one for each of any number of requested areas.
const LONGEST_BODY = '10mb';

const NO_APPLICATION = 'There is no such current application.';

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

function listApplications(review, history, { q, area, decision, needs_review, fail_or_unclear }) {
  const stateOf = decisionStates(history);
  const entries = review.map((entry) => ({ ...entry, decisionState: stateOf(entry.id) }));
  const filters = {
    q,
    area,
    decision,
    needsReview: needs_review === 'true',
    failOrUnclear: fail_or_unclear === 'true',
  };
  return {
    total: entries.length,
    areas: allAreas(entries),
    applications: filterReview(entries, filters).map(summaryOf),
  };
}

/**
 * A web page elsewhere can post a form or plain text to this computer, but not JSON without asking
 * first, which this app never allows. So only a person using the app can record a decision.
 */
function jsonOnly(request, response, next) {
  if (!request.is('application/json')) {
    return response.status(415).json({ error: 'Send the decision as JSON.' });
  }
  next();
}

function recordDecision(outputDir, store) {
  return (request, response) => {
    const sent = request.body;
    const found = readReview(outputDir).find(({ id }) => id === sent.application_id);
    if (!found) return response.status(404).json({ error: NO_APPLICATION });
    const refusal = refusalOf(sent, found.ruleChecks);
    if (refusal) {
      const { status, ...body } = refusal;
      return response.status(status).json(body);
    }
    const entry = newEntry(found.id, sent, new Date());
    store.add(entry);
    response.status(201).json(entry);
  };
}

function reviewApi(outputDir, store) {
  const api = express.Router();
  api.use((request, response, next) => {
    response.set('Cache-Control', 'no-store'); // a rerun must show, and no copy should be kept
    next();
  });
  api.get('/applications', (request, response) => {
    response.json(listApplications(readReview(outputDir), store.all(), request.query));
  });
  // The id is a query parameter because it is typed text, which may hold slashes or dots.
  api.get('/application', (request, response) => {
    const entry = readReview(outputDir).find(({ id }) => id === request.query.id);
    if (!entry) return response.status(404).json({ error: NO_APPLICATION });
    // What was decided on the applications this one supersedes is shown, but decides nothing here.
    const shown = new Set([entry.id, ...entry.supersededIds]);
    const decisions = store.all().filter(({ application_id }) => shown.has(application_id));
    response.json({ ...detailOf(entry), decisions });
  });
  api.get('/decisions.csv', (request, response) => {
    response.attachment('decisions.csv').send(decisionsCsv(store.all()));
  });
  const readJson = express.json({ limit: LONGEST_BODY });
  api.post('/decisions', jsonOnly, readJson, recordDecision(outputDir, store));
  api.use((error, request, response, next) => {
    if (error instanceof OutputError) return response.status(503).json({ error: error.message });
    if (error.expose) {
      // The request's body could not be read: not JSON, too long, or in an unknown encoding.
      return response.status(error.status).json({ error: `Nothing was recorded: ${error.message}` });
    }
    next(error);
  });
  return api;
}

/**
 * The review app: the API over the pipeline's output in `outputDir`, which it only reads, and the
 * staff's decisions in `store`, and the built web app in `webDir`, if given.
 */
export function createApp({ outputDir, store, webDir }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(localOnly);
  app.use('/api', reviewApi(outputDir, store));
  if (webDir) app.use(express.static(webDir));
  return app;
}

/**
 * Serves the app on `port` of this computer only, keeping decisions in `stateDir`. Resolves to the
 * listening server.
 */
export function startServer({ port, stateDir, ...options }) {
  const store = openDecisionStore(stateDir);
  const app = createApp({ ...options, store });
  const server = createServer({ maxHeaderSize: LONGEST_HEADERS }, app);
  server.once('close', store.close);
  return new Promise((resolve, reject) => {
    const failed = (error) => {
      store.close();
      reject(error);
    };
    server.once('error', failed);
    server.listen(port, HOST, () => {
      server.off('error', failed);
      resolve(server);
    });
  });
}
