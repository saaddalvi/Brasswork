import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { startServer } from '../src/server.js';
import { application, draftWith, jsonLines, pipelineFolders, reply as modelReply } from './helpers.js';

/** The app serving an output folder. Returns a function that gets a path and returns the reply. */
async function serving(t, outputDir, options = {}) {
  const server = await startServer({ outputDir, port: 0, ...options });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path) => {
    const response = await fetch(base + path);
    const type = response.headers.get('content-type') ?? '';
    const body = type.includes('json') ? await response.json() : await response.text();
    return { status: response.status, body };
  };
}

/** The app on the output of an offline run over the given input lines. */
async function appFor(t, lines) {
  return serving(t, pipelineFolders(t, lines).outputDir);
}

/** An application by an applicant of their own; pass fields to override. */
function person(id, name, fields = {}) {
  const applicant = { name, email: `${id}@example.com`, phone: '', date_of_birth: '1990-01-01' };
  return application(id, { ...fields, applicant: { ...applicant, ...fields.applicant } });
}

const ids = (reply) => reply.body.applications.map((listed) => listed.application_id);

test('the list has each current application with its draft flag and rule results', async (t) => {
  const earlier = person('A1', 'Asha Rao', { submitted_at: '2026-11-01T10:00:00+05:30' });
  const later = person('A2', 'Asha Rao', {
    applicant: { email: 'A1@example.com' },
    requested_areas: ['WOOD', 'NOWHERE'],
    experience: 'I have carved spoons from wood.',
    availability: { notes: 'Evenings suit me.' },
  });
  const get = await appFor(t, [earlier, later, 'not json']);

  const reply = await get('/api/applications');

  assert.equal(reply.status, 200);
  assert.deepEqual(ids(reply), ['A2']);
  assert.equal(reply.body.total, 1);
  const [listed] = reply.body.applications;
  assert.equal(listed.name, 'Asha Rao');
  assert.deepEqual(listed.requested_areas, ['WOOD', 'NOWHERE']);
  assert.deepEqual(listed.tags, ['woodworking']);
  assert.equal(listed.needs_review, false);
  assert.equal(listed.fails, 2); // no induction for WOOD, unknown area NOWHERE
  assert.equal(listed.unclear, 1); // availability is only a note
});

/** Three applications that differ in area, review flag and rule results. */
function threeApplications() {
  const fine = {
    availability: { timezone: 'Asia/Kolkata', windows: [{ day: 'Sat', from: '10:00', to: '13:00' }] },
    inductions: [{ induction: 'IND-WOOD', completed_on: '2026-06-01' }],
  };
  return [
    person('PASSES', 'Meera Nair', { ...fine, experience: 'I carve wooden bowls.' }),
    person('FAILS', 'Ravi Shah', {
      requested_areas: ['METAL'],
      project_idea: 'A steel gate. I have asthma.',
    }),
    person('UNCLEAR', 'Dev Pillai', {
      ...fine,
      applicant: { phone: 7000012345 },
      availability: { notes: 'Most weekends.' },
      experience: 'I carve wooden bowls too.',
    }),
  ];
}

test('the list is filtered by text, whatever the case or spacing', async (t) => {
  const get = await appFor(t, threeApplications());
  const found = async (q) => ids(await get(`/api/applications?q=${encodeURIComponent(q)}`));

  assert.deepEqual(await found('meera   NAIR'), ['PASSES']); // name
  assert.deepEqual(await found('fails'), ['FAILS']); // id
  assert.deepEqual(await found('unclear@example'), ['UNCLEAR']); // email
  assert.deepEqual(await found('7000012345'), ['UNCLEAR']); // phone typed as a number
  assert.deepEqual(await found('wooden bowls.'), ['PASSES']); // experience
  assert.deepEqual(await found('steel gate'), ['FAILS']); // project idea
  assert.deepEqual(await found('weekends'), ['UNCLEAR']); // availability note
  assert.deepEqual(await found('metalwork'), ['FAILS']); // draft tag and summary
  assert.deepEqual(await found('zebra'), []);
  assert.deepEqual(await found('  '), ['PASSES', 'FAILS', 'UNCLEAR']);
});

test('the list is filtered by requested area, review flag and rule results', async (t) => {
  const get = await appFor(t, threeApplications());
  const found = async (query) => ids(await get(`/api/applications?${query}`));

  assert.deepEqual(await found('area=METAL'), ['FAILS']);
  assert.deepEqual(await found('area=WOOD'), ['PASSES', 'UNCLEAR']);
  assert.deepEqual(await found('needs_review=true'), ['FAILS']);
  assert.deepEqual(await found('fail_or_unclear=true'), ['FAILS', 'UNCLEAR']);
  assert.deepEqual(await found('fail_or_unclear=true&area=WOOD'), ['UNCLEAR']);
  assert.deepEqual(await found('fail_or_unclear=true&area=WOOD&q=meera'), []);

  const { body } = await get('/api/applications?area=METAL');
  assert.equal(body.total, 3);
  assert.deepEqual(body.areas, ['METAL', 'WOOD']); // every requested area, whatever is filtered
});

const applicationPath = (id) => `/api/application?id=${encodeURIComponent(id)}`;

test('one application is given as typed, with its rule results and its draft', async (t) => {
  const odd = 'A/1 & "two",\nlines';
  const markup = '<script>alert(1)</script> I carve wooden bowls.';
  const typed = person(odd, 'Asha <b>Rao</b>', { experience: markup, extra: { stated: [1, null] } });
  const get = await appFor(t, [person('OTHER', 'Ravi Shah'), typed]);

  const { status, body } = await get(applicationPath(odd));

  assert.equal(status, 200);
  assert.deepEqual(body.application, typed);
  assert.equal(body.draft.application_id, odd);
  assert.equal(body.draft.drafted_by, 'offline');
  assert.deepEqual(
    body.rule_checks.map((row) => [row.area_id, row.check, row.result]),
    [
      ['WOOD', 'area_open', 'pass'],
      ['WOOD', 'age', 'pass'],
      ['WOOD', 'induction', 'fail'],
      ['WOOD', 'availability', 'fail'],
    ],
  );
});

test('an unknown application is not found', async (t) => {
  const get = await appFor(t, [person('A1', 'Asha Rao')]);

  assert.equal((await get(applicationPath('A2'))).status, 404);
  assert.equal((await get('/api/application')).status, 404);
  assert.equal((await get('/api/application?id=A1&id=A1')).status, 404);
});

test('the output of a model run is shown the same way', async (t) => {
  const respond = () => modelReply({ summary: 'Wants to carve.', tags: ['woodworking'] });
  const { outputDir } = await draftWith(t, respond, [person('A1', 'Asha Rao')]);
  const get = await serving(t, outputDir);

  assert.deepEqual((await get('/api/applications')).body.applications[0].tags, ['woodworking']);
  const { body } = await get(applicationPath('A1'));
  assert.equal(body.draft.summary, 'Wants to carve.');
  assert.equal(body.draft.drafted_by, 'llm');
  assert.equal(body.draft.model, 'test-model');
});

test('an id that is not well-formed text can still be listed and opened', async (t) => {
  const line = JSON.stringify(person('A?', 'Asha Rao')).replace('"A?"', '"A\\ud800"');
  const get = await appFor(t, [line]);

  const [listed] = (await get('/api/applications')).body.applications;
  const { status, body } = await get(applicationPath(listed.application_id));

  assert.equal(status, 200);
  assert.equal(body.rule_checks.length, 4);
  assert.equal(body.draft.drafted_by, 'offline');
});

test('a value nested too deeply to show does not stop the list or the detail', async (t) => {
  const nested = JSON.stringify(person('A1', 'Asha Rao', { experience: 'DEEP' })).replace(
    '"DEEP"',
    '['.repeat(100_000) + ']'.repeat(100_000),
  );
  const get = await appFor(t, [nested]);

  assert.deepEqual(ids(await get('/api/applications?q=asha')), ['A1']);
  const { status, body } = await get(applicationPath('A1'));
  assert.equal(status, 200);
  assert.match(JSON.stringify(body.application.experience), /nested too deeply to show/);
});

test('missing output files are named, with the command that writes them', async (t) => {
  const { outputDir } = pipelineFolders(t, [person('A1', 'Asha Rao')]);
  rmSync(join(outputDir, 'drafts.jsonl'));
  const get = await serving(t, outputDir);

  for (const path of ['/api/applications', applicationPath('A1')]) {
    const { status, body } = await get(path);
    assert.equal(status, 503);
    assert.match(body.error, /drafts\.jsonl/);
    assert.doesNotMatch(body.error, /rule_checks/);
    assert.ok(body.error.includes(`npm run pipeline -- --input data --output "${outputDir}"`));
  }
});

test('a folder that does not exist yet is served once the pipeline has written it', async (t) => {
  const made = pipelineFolders(t, [person('A1', 'Asha Rao')]);
  const later = join(made.inputDir, 'later');
  const get = await serving(t, later);
  assert.equal((await get('/api/applications')).status, 503);

  mkdirSync(later);
  for (const file of readdirSync(made.outputDir)) {
    writeFileSync(join(later, file), made.read(file));
  }

  assert.deepEqual(ids(await get('/api/applications')), ['A1']);
});

test('output files that cannot be read, or do not belong together, are reported', async (t) => {
  const { outputDir, read } = pipelineFolders(t, [person('A1', 'Asha Rao')]);
  const get = await serving(t, outputDir);
  const broken = {
    'drafts.jsonl': ['{"application_id":', ''],
    'rule_checks.csv': ['application_id,area_id,check,result,detail\nA1,"WO'],
    'current_applications.jsonl': ['not json\n'],
  };

  for (const [file, texts] of Object.entries(broken)) {
    const good = read(file);
    for (const text of texts) {
      writeFileSync(join(outputDir, file), text);
      const { status, body } = await get('/api/applications');
      assert.equal(status, 503, `${file}: ${text}`);
      assert.match(body.error, /npm run pipeline/);
    }
    writeFileSync(join(outputDir, file), good);
  }
});

test('using the app changes no file of the input or the output', async (t) => {
  const { inputDir, outputDir } = pipelineFolders(t, [person('A1', 'Asha Rao')]);
  const contents = () =>
    [inputDir, outputDir].flatMap((folder) =>
      readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => [entry.name, readFileSync(join(folder, entry.name), 'utf8')]),
    );
  const before = contents();
  const get = await serving(t, outputDir);

  await get('/api/applications?q=asha&fail_or_unclear=true');
  await get(applicationPath('A1'));

  assert.deepEqual(contents(), before);
});

test('the app listens to this computer only, and answers only to its local names', async (t) => {
  const { outputDir } = pipelineFolders(t, [person('A1', 'Asha Rao')]);
  const server = await startServer({ outputDir, port: 0 });
  t.after(() => server.close());
  const { address, port } = server.address();
  assert.equal(address, '127.0.0.1');

  // A web page elsewhere can point its own host name at this computer to read the replies.
  const statusFor = (host) =>
    new Promise((resolve, reject) => {
      const options = { host: address, port, path: '/api/applications', headers: { host } };
      request(options, (response) => {
        response.resume();
        resolve(response.statusCode);
      })
        .on('error', reject)
        .end();
    });
  assert.equal(await statusFor(`localhost:${port}`), 200);
  assert.equal(await statusFor(`127.0.0.1:${port}`), 200);
  assert.equal(await statusFor(`attacker.example:${port}`), 403);
});

test('the built web app is served from the same process, with scripts limited to its own', async (t) => {
  const { inputDir, outputDir } = pipelineFolders(t, [person('A1', 'Asha Rao')]);
  const webDir = join(inputDir, 'web');
  mkdirSync(webDir);
  writeFileSync(join(webDir, 'index.html'), '<!doctype html><title>Intake</title>');
  const server = await startServer({ outputDir, webDir, port: 0 });
  t.after(() => server.close());

  const response = await fetch(`http://127.0.0.1:${server.address().port}/`);

  assert.equal(response.status, 200);
  assert.match(await response.text(), /Intake/);
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
});

test('a port already in use is an error, not a silent second server', async (t) => {
  const { outputDir } = pipelineFolders(t, [person('A1', 'Asha Rao')]);
  const server = await startServer({ outputDir, port: 0 });
  t.after(() => server.close());

  await assert.rejects(startServer({ outputDir, port: server.address().port }), /EADDRINUSE/);
});

test('ids that the output files cannot tell apart do not mix two applicants', async (t) => {
  const line = (name, escape) =>
    JSON.stringify(person('ID', name)).replace('"ID"', `"A\\${escape}"`);
  const made = pipelineFolders(t, [line('Asha Rao', 'ud800'), line('Ravi Shah', 'ud801')]);
  const get = await serving(t, made.outputDir);

  const { body } = await get('/api/applications');

  assert.deepEqual(body.applications.map((listed) => listed.name), ['Asha Rao']);
  assert.match(made.read('rejected.csv'), /^2,.*already used on line 1 \(different content\)/m);
  assert.equal((await get(applicationPath(body.applications[0].application_id))).body.rule_checks.length, 4);
});

test('a very long id, area or search can still be opened and filtered', async (t) => {
  const id = 'क'.repeat(5_000);
  const area = 'Z'.repeat(30_000);
  const get = await appFor(t, [person(id, 'Asha Rao', { requested_areas: [area] })]);

  assert.equal((await get(applicationPath(id))).status, 200);
  assert.deepEqual(ids(await get(`/api/applications?area=${area}`)), [id]);
  assert.deepEqual(ids(await get(`/api/applications?q=${area}`)), []);
});

test('an area that is not well-formed text can be filtered on', async (t) => {
  const line = JSON.stringify(person('A1', 'Asha Rao', { requested_areas: ['AREA'] }));
  const get = await appFor(t, [line.replace('"AREA"', '"X\\ud800"')]);

  const { areas } = (await get('/api/applications')).body;

  assert.deepEqual(ids(await get(`/api/applications?${new URLSearchParams({ area: areas[0] })}`)), ['A1']);
});

test('rule results that are missing are reported, never shown as passing', async (t) => {
  const { outputDir, read } = pipelineFolders(t, [
    person('A1', 'Asha Rao', { requested_areas: ['WOOD', 'METAL'] }),
  ]);
  const get = await serving(t, outputDir);
  const rows = read('rule_checks.csv').trimEnd().split('\n');

  // Cut after the header, within an area's checks, and between the two areas.
  for (const kept of [1, 3, 5]) {
    writeFileSync(join(outputDir, 'rule_checks.csv'), `${rows.slice(0, kept).join('\n')}\n`);
    const { status, body } = await get('/api/applications');
    assert.equal(status, 503, `${kept} lines kept`);
    assert.match(body.error, /rule_checks\.csv .* A1/);
  }
});

test('a phone number is found however it was spaced', async (t) => {
  const get = await appFor(t, [
    person('A1', 'Asha Rao', { applicant: { phone: '+91 70000-12345' } }),
    person('A2', 'Ravi Shah', { experience: 'Made 12 boxes in 2345.' }),
  ]);
  const found = async (q) => ids(await get(`/api/applications?${new URLSearchParams({ q })}`));

  assert.deepEqual(await found('7000012345'), ['A1']);
  assert.deepEqual(await found('+91 (70000) 12345'), ['A1']);
  assert.deepEqual(await found('12 boxes'), ['A2']);
});
