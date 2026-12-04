import assert from 'node:assert/strict';
import { readdirSync, rmSync } from 'node:fs';
import { test } from 'node:test';
import { fromCsv } from '../src/csv.js';
import { person, pipelineFolders, rerun, serving } from './helpers.js';

const applicationPath = (id) => `/api/application?id=${encodeURIComponent(id)}`;

/** A decision as the form sends it; pass fields to override. */
function decision(id, fields = {}) {
  return { application_id: id, decision: 'ask_for_information', reviewer: 'Priya', ...fields };
}

const history = async (app, id) => (await app(applicationPath(id))).body.decisions;

test('a recorded decision appears in the history of its application', async (t) => {
  const app = await serving(t, pipelineFolders(t, [person('A1', 'Asha Rao')]).outputDir);
  assert.deepEqual(await history(app, 'A1'), []);

  const reply = await app.post(
    '/api/decisions',
    decision('A1', { reviewer: '  Priya  ', note: 'Ask which wood.' }),
  );
  await app.post('/api/decisions', decision('A1', { decision: 'decline', reason: 'Withdrew.' }));

  assert.equal(reply.status, 201);
  const [first, second] = await history(app, 'A1');
  const { decided_at, ...rest } = first;
  assert.deepEqual(rest, {
    application_id: 'A1',
    reviewer: 'Priya',
    decision: 'ask_for_information',
    reason: '',
    note: 'Ask which wood.',
  });
  assert.match(decided_at, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  assert.deepEqual([second.decision, second.reason], ['decline', 'Withdrew.']);
});

test('a decision that lacks what it requires is refused and not recorded', async (t) => {
  const app = await serving(t, pipelineFolders(t, [person('A1', 'Asha Rao')]).outputDir);
  const refused = [
    [{ decision: 'approve' }, /book an induction, ask for more information, or decline/],
    [{ decision: undefined }, /book an induction/],
    [{ reviewer: undefined }, /reviewer/],
    [{ reviewer: ' \n ' }, /reviewer/],
    [{ reviewer: '​⁠' }, /reviewer/], // invisible characters only
    [{ reviewer: 7 }, /reviewer/],
    [{ decision: 'decline' }, /reason/i],
    [{ decision: 'decline', reason: '   ' }, /reason/i],
    [{ decision: 'decline', note: 'Not a reason.' }, /reason/i],
    [{ note: ['a list'] }, /note must be text/i],
    [{ reason: { text: 'x' } }, /reason must be text/i],
  ];

  for (const [fields, message] of refused) {
    const { status, body } = await app.post('/api/decisions', decision('A1', fields));
    assert.equal(status, 400, JSON.stringify(fields));
    assert.match(body.error, message, JSON.stringify(fields));
  }

  assert.deepEqual(await history(app, 'A1'), []);
});

test('a decision is recorded only for a current application, from a JSON request', async (t) => {
  const earlier = person('A1', 'Asha Rao', { submitted_at: '2026-11-01T10:00:00+05:30' });
  const later = person('A2', 'Asha Rao', { applicant: { email: 'A1@example.com' } });
  const app = await serving(t, pipelineFolders(t, [earlier, later]).outputDir);
  const statusOf = async (body, type) => (await app.post('/api/decisions', body, type)).status;

  assert.equal(await statusOf(decision('A1')), 404); // superseded
  assert.equal(await statusOf(decision('A9')), 404);
  assert.equal(await statusOf(decision(undefined)), 404);
  assert.equal(await statusOf('{"application_id":'), 400);
  assert.equal(await statusOf('[]'), 404);
  // A page elsewhere can post a form or plain text to this computer without asking first.
  assert.equal(await statusOf(JSON.stringify(decision('A2')), 'text/plain'), 415);
  assert.equal(await statusOf('application_id=A2', 'application/x-www-form-urlencoded'), 415);

  assert.deepEqual(await history(app, 'A2'), []);
  assert.equal((await app('/api/decisions')).status, 404);
});

const FINE = {
  availability: { timezone: 'Asia/Kolkata', windows: [{ day: 'Sat', from: '10:00', to: '13:00' }] },
  inductions: [{ induction: 'IND-WOOD', completed_on: '2026-06-01' }],
};

const failure = (check, detail) => ({ area_id: 'WOOD', check, detail });
const BOTH_FAILURES = [
  failure('induction', 'no IND-WOOD on record'),
  failure('availability', 'no availability given'),
];

test('booking over a failed check needs the failures shown and a note', async (t) => {
  // No induction on record and no availability: both checks fail.
  const app = await serving(t, pipelineFolders(t, [person('A1', 'Asha Rao')]).outputDir);
  const book = (fields) =>
    app.post('/api/decisions', decision('A1', { decision: 'book_induction', ...fields }));

  for (const seen_failures of [undefined, [], 'all', [null], [BOTH_FAILURES[0]]]) {
    const { status, body } = await book({ note: 'Checked by phone.', seen_failures });
    assert.equal(status, 409, JSON.stringify(seen_failures));
    assert.match(body.error, /failed check/);
    assert.deepEqual(
      body.failed_checks.map((row) => [row.area_id, row.check]),
      [
        ['WOOD', 'induction'],
        ['WOOD', 'availability'],
      ],
    );
  }
  const withoutNote = await book({ seen_failures: BOTH_FAILURES });
  assert.equal(withoutNote.status, 400);
  assert.match(withoutNote.body.error, /note/);
  assert.deepEqual(await history(app, 'A1'), []);

  assert.equal((await book({ seen_failures: BOTH_FAILURES, note: 'Saw the card.' })).status, 201);
  assert.equal((await history(app, 'A1'))[0].decision, 'book_induction');
});

test('only booking, and only over a fail, asks for more than the usual fields', async (t) => {
  const unclear = { ...FINE, availability: { notes: 'Most weekends.' } };
  const lines = [person('FAILS', 'Ravi Shah'), person('UNCLEAR', 'Dev Pillai', unclear)];
  const app = await serving(t, pipelineFolders(t, lines).outputDir);
  const statusOf = async (id, fields) =>
    (await app.post('/api/decisions', decision(id, fields))).status;

  assert.equal(await statusOf('UNCLEAR', { decision: 'book_induction' }), 201);
  assert.equal(await statusOf('FAILS', { decision: 'ask_for_information' }), 201);
  assert.equal(await statusOf('FAILS', { decision: 'decline', reason: 'No.' }), 201);
});

test('a failure that appears in a rerun must be shown before booking', async (t) => {
  const made = pipelineFolders(t, [person('A1', 'Asha Rao', FINE)]);
  const app = await serving(t, made.outputDir);
  rerun(made, [person('A1', 'Asha Rao')]);

  const reply = await app.post(
    '/api/decisions',
    decision('A1', { decision: 'book_induction', note: 'Fine.', seen_failures: [] }),
  );

  assert.equal(reply.status, 409);
  assert.deepEqual(await history(app, 'A1'), []);
});

test('history outlasts a rerun and a restart, and the pipeline output holds none of it', async (t) => {
  const lines = [person('A1', 'Asha Rao')];
  const made = pipelineFolders(t, lines);
  const first = await serving(t, made.outputDir);
  const files = () => readdirSync(made.outputDir).map((file) => [file, made.read(file)]);
  const before = files();
  await first.post('/api/decisions', decision('A1'));
  const recorded = await history(first, 'A1');
  assert.deepEqual(files(), before); // decisions are not kept with the drafts

  rmSync(made.outputDir, { recursive: true });
  rerun(made, lines);
  assert.deepEqual(await history(first, 'A1'), recorded);
  await first.close();
  const second = await serving(t, made.outputDir);

  assert.deepEqual(await history(second, 'A1'), recorded);
});

test('history of a superseded application shows on the current one, and nothing is carried', async (t) => {
  const earlier = person('A1', 'Asha Rao', { submitted_at: '2026-11-01T10:00:00+05:30' });
  const other = person('B1', 'Ravi Shah');
  const made = pipelineFolders(t, [earlier, other]);
  const app = await serving(t, made.outputDir);
  await app.post('/api/decisions', decision('A1', { decision: 'decline', reason: 'Too soon.' }));
  await app.post('/api/decisions', decision('B1'));

  const later = person('A2', 'Asha Rao', { applicant: { email: 'A1@example.com' } });
  rerun(made, [earlier, other, later]);

  assert.deepEqual(
    (await history(app, 'A2')).map((entry) => [entry.application_id, entry.decision]),
    [['A1', 'decline']],
  );
  const listed = (await app('/api/applications')).body.applications;
  assert.deepEqual(
    listed.map((entry) => [entry.application_id, entry.decision_state]),
    [
      ['B1', 'ask_for_information'],
      ['A2', 'undecided'],
    ],
  );

  await app.post('/api/decisions', decision('A2'));
  assert.deepEqual(
    (await history(app, 'A2')).map((entry) => entry.application_id),
    ['A1', 'A2'],
  );
});

test('the list is filtered by decision state, taken from the latest entry', async (t) => {
  const lines = ['BOOKED', 'ASKED', 'DECLINED', 'NONE'].map((id) => person(id, id, FINE));
  const app = await serving(t, pipelineFolders(t, lines).outputDir);
  const record = (id, fields) => app.post('/api/decisions', decision(id, fields));
  await record('BOOKED');
  await record('BOOKED', { decision: 'book_induction' });
  await record('ASKED');
  await record('DECLINED', { decision: 'decline', reason: 'No.' });
  const found = async (query) => {
    const { body } = await app(`/api/applications?${query}`);
    return body.applications.map((listed) => listed.application_id);
  };

  assert.deepEqual(await found('decision=book_induction'), ['BOOKED']);
  assert.deepEqual(await found('decision=ask_for_information'), ['ASKED']);
  assert.deepEqual(await found('decision=decline'), ['DECLINED']);
  assert.deepEqual(await found('decision=undecided'), ['NONE']);
  assert.deepEqual(await found('decision=decline&q=asked'), []);
  assert.equal((await found('')).length, 4);
});

const exported = async (app) => {
  const reply = await app('/api/decisions.csv');
  assert.equal(reply.status, 200);
  return reply;
};

test('the export has the whole history, marking the latest entry of each application', async (t) => {
  const earlier = person('A1', 'Asha Rao', { submitted_at: '2026-11-01T10:00:00+05:30' });
  const made = pipelineFolders(t, [earlier, person('B1', 'Ravi Shah')]);
  const app = await serving(t, made.outputDir);
  const header = 'application_id,decided_at,reviewer,decision,reason,note,is_latest\n';
  assert.equal((await exported(app)).body, header);

  await app.post('/api/decisions', decision('A1'));
  await app.post('/api/decisions', decision('B1', { note: 'Two "quotes",\nand a line.' }));
  await app.post('/api/decisions', decision('A1', { decision: 'decline', reason: 'No.' }));
  const later = person('A2', 'Asha Rao', { applicant: { email: 'A1@example.com' } });
  rerun(made, [earlier, later]); // B1 is gone, and A1 is superseded

  const reply = await exported(app);
  assert.match(reply.headers.get('content-type'), /^text\/csv/);
  assert.equal(reply.headers.get('content-disposition'), 'attachment; filename=decisions.csv');
  assert.deepEqual(
    fromCsv(reply.body).map(({ decided_at, ...row }) => Object.values(row)),
    [
      ['A1', 'Priya', 'ask_for_information', '', '', 'false'],
      ['B1', 'Priya', 'ask_for_information', '', 'Two "quotes",\nand a line.', 'true'],
      ['A1', 'Priya', 'decline', 'No.', '', 'true'],
    ],
  );
  rmSync(made.outputDir, { recursive: true });
  assert.equal((await exported(app)).body, reply.body); // the history needs no pipeline output
});

test('no field of the export is read by a spreadsheet as a formula', async (t) => {
  const id = '=HYPERLINK("http://example.com")';
  const app = await serving(t, pipelineFolders(t, [person(id, 'Asha Rao')]).outputDir);

  await app.post(
    '/api/decisions',
    decision(id, { reviewer: '@SUM(A1)', decision: 'decline', reason: '+1', note: '-2+3' }),
  );
  await app.post('/api/decisions', decision(id, { reviewer: '＝1+1', note: 'a = b - c' }));
  await app.post('/api/decisions', decision(id, { note: '​=1' }));

  const rows = fromCsv((await exported(app)).body);
  assert.deepEqual(
    rows.map((row) => [row.application_id, row.reviewer, row.reason, row.note]),
    [
      [`'${id}`, "'@SUM(A1)", "'+1", "'-2+3"],
      [`'${id}`, "'＝1+1", '', 'a = b - c'],
      [`'${id}`, 'Priya', '', "'​=1"],
    ],
  );
});

test('a failure whose detail changed in a rerun must be shown again', async (t) => {
  const aged = (date_of_birth) => [person('A1', 'Asha Rao', { ...FINE, applicant: { date_of_birth } })];
  const made = pipelineFolders(t, aged('2012-01-01'));
  const app = await serving(t, made.outputDir);
  const seen_failures = (await app(applicationPath('A1'))).body.rule_checks.filter(
    (row) => row.result === 'fail',
  );
  assert.equal(seen_failures.length, 1);
  rerun(made, aged('2020-01-01'));

  const { status } = await app.post(
    '/api/decisions',
    decision('A1', { decision: 'book_induction', note: 'Fine.', seen_failures }),
  );

  assert.equal(status, 409);
});

test('a name or reason with nothing to read in it is no name or reason', async (t) => {
  const app = await serving(t, pipelineFolders(t, [person('A1', 'Asha Rao')]).outputDir);

  for (const empty of ['\u0000', '\u0001\u001b', '\u2800', '\u3164', ' - . ']) {
    for (const fields of [{ reviewer: empty }, { decision: 'decline', reason: empty }]) {
      const { status } = await app.post('/api/decisions', decision('A1', fields));
      assert.equal(status, 400, JSON.stringify(fields));
    }
  }
});

test('a request the app cannot read is answered without its inner workings', async (t) => {
  const app = await serving(t, pipelineFolders(t, [person('A1', 'Asha Rao')]).outputDir);

  const reply = await app.post('/api/decisions', '{}', 'application/json; charset=latin1');

  assert.equal(reply.status, 415);
  assert.match(reply.body.error, /Nothing was recorded/);
});

test('no cell is a formula to a spreadsheet that also splits at semicolons or lines', async (t) => {
  const app = await serving(t, pipelineFolders(t, [person('A1', 'Asha Rao')]).outputDir);

  await app.post(
    '/api/decisions',
    decision('A1', { reviewer: 'P;=1', reason: 'ok\n=2', note: 'a;\t@b; c; d-e' }),
  );

  const [row] = fromCsv((await exported(app)).body);
  assert.deepEqual([row.reviewer, row.reason, row.note], ["P;'=1", "ok\n'=2", "a;\t'@b; c; d-e"]);
});
