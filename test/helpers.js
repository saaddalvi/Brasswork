import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jsonLines } from '../src/json-lines.js';
import { runPipeline, runPipelineWithModel } from '../src/pipeline.js';
import { startServer } from '../src/server.js';

export const AREAS = JSON.parse(readFileSync(new URL('../data/areas.json', import.meta.url), 'utf8'));

/**
 * A temporary data folder holding the given input lines, and the supplied areas file with any
 * top-level fields in `areas` replaced. Returns the folders and a reader for the output files.
 */
function folders(t, lines, areas) {
  const root = mkdtempSync(join(tmpdir(), 'intake-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const text = lines.map((line) => (typeof line === 'string' ? line : JSON.stringify(line)));
  writeFileSync(join(root, 'applications.jsonl'), text.join('\n') + '\n');
  writeFileSync(join(root, 'areas.json'), JSON.stringify({ ...AREAS, ...areas }));
  const outputDir = join(root, 'out');
  const read = (file) => readFileSync(join(outputDir, file), 'utf8');
  return { inputDir: root, outputDir, read };
}

/**
 * A temporary data folder holding the given labelled samples and the supplied areas file, and an
 * output folder for an evaluation. `read` reads a file from the output folder.
 */
export function sampleFolders(t, samples) {
  const root = mkdtempSync(join(tmpdir(), 'intake-eval-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (lines) =>
    writeFileSync(
      join(root, 'labelled_sample.jsonl'),
      lines.map((line) => `${JSON.stringify(line)}\n`).join(''),
    );
  write(samples);
  writeFileSync(join(root, 'areas.json'), JSON.stringify(AREAS));
  const outputDir = join(root, 'out');
  const read = (file) => readFileSync(join(outputDir, file), 'utf8');
  return { dataDir: root, outputDir, read, writeSamples: write };
}

/** Runs the offline pipeline on the given input lines and returns a reader for its output files. */
export function run(t, lines, areas = {}) {
  return pipelineFolders(t, lines, areas).read;
}

/** Runs the offline pipeline on the given input lines and returns the input and output folders. */
export function pipelineFolders(t, lines, areas = {}) {
  const made = folders(t, lines, areas);
  runPipeline(made);
  return made;
}

export { jsonLines };

/**
 * A stand-in for a chat completions endpoint on this machine. `respond` is given the request number,
 * from 1, and the request, and returns `{ content }` for an ordinary reply, `{ status, headers, body }`
 * for anything else, or `'hang'` to never answer. Every request received is kept in `requests`.
 */
export async function fakeEndpoint(t, respond) {
  const requests = [];
  const server = createServer(async (request, response) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    const received = { url: request.url, headers: request.headers, body: JSON.parse(text) };
    requests.push(received);
    const reply = respond(requests.length, received);
    if (reply === 'hang') return;
    const { status = 200, headers = {}, content, body } = reply;
    response.writeHead(status, { 'content-type': 'application/json', ...headers });
    response.end(body ?? JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { baseUrl: `http://127.0.0.1:${server.address().port}/v1`, requests };
}

/** An ordinary reply carrying a draft; pass fields to override. */
export function reply(fields = {}) {
  const draft = { tags: [], summary: 'A short note.', needs_review: false, ...fields };
  return { content: JSON.stringify(draft) };
}

/**
 * Runs the pipeline with a model at a fake endpoint. Returns the drafts, the requests the endpoint
 * received, the waits asked for between attempts (which do not really happen) and the failures.
 */
export async function draftWith(t, respond, lines, { areas, settings } = {}) {
  const endpoint = await fakeEndpoint(t, respond);
  const { inputDir, outputDir, read } = folders(t, lines, areas);
  const waits = [];
  const failures = [];
  const model = {
    baseUrl: endpoint.baseUrl,
    model: 'test-model',
    apiKey: 'test-key',
    wait: async (milliseconds) => waits.push(milliseconds),
    ...settings,
  };
  const onFailure = (applicationId, reason) => failures.push({ applicationId, reason });
  const counts = await runPipelineWithModel({ inputDir, outputDir, model, onFailure });
  const drafts = jsonLines(read('drafts.jsonl'));
  return { drafts, requests: endpoint.requests, waits, failures, counts, read, outputDir };
}

/** A usable application; pass fields to override. */
export function application(id, { applicant, ...fields } = {}) {
  return {
    application_id: id,
    submitted_at: '2026-11-10T10:00:00+05:30',
    applicant: { name: 'Asha Rao', email: 'asha@example.com', phone: '+917000000001', ...applicant },
    requested_areas: ['WOOD'],
    ...fields,
  };
}

/** An application by an applicant of their own; pass fields to override. */
export function person(id, name, fields = {}) {
  const applicant = { name, email: `${id}@example.com`, phone: '', date_of_birth: '1990-01-01' };
  return application(id, { ...fields, applicant: { ...applicant, ...fields.applicant } });
}

/** Where a test's app keeps its decisions: beside the output folder, in the temporary folder. */
export const stateDirFor = (outputDir) => `${outputDir}-state`;

/**
 * The app serving an output folder. Returns a function that gets a path and returns the reply; its
 * `post` sends a body as JSON, and its `close` stops the app.
 */
export async function serving(t, outputDir) {
  const server = await startServer({ outputDir, stateDir: stateDirFor(outputDir), port: 0 });
  const close = () => new Promise((resolve) => server.close(resolve));
  t.after(close);
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = async (path, options) => {
    const response = await fetch(base + path, options);
    const type = response.headers.get('content-type') ?? '';
    const body = type.includes('json') ? await response.json() : await response.text();
    return { status: response.status, headers: response.headers, body };
  };
  const get = (path) => send(path);
  get.post = (path, body, type = 'application/json') =>
    send(path, {
      method: 'POST',
      headers: { 'content-type': type },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  get.close = close;
  return get;
}

/** Runs the offline pipeline again into the same output folder, over new input lines. */
export function rerun({ inputDir, outputDir }, lines) {
  const text = lines.map((line) => `${JSON.stringify(line)}\n`).join('');
  writeFileSync(join(inputDir, 'applications.jsonl'), text);
  runPipeline({ inputDir, outputDir });
}
