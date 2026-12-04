import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runPipeline } from '../src/pipeline.js';

/** Runs the pipeline on the given input lines and returns a reader for its output files. */
function run(t, lines) {
  const root = mkdtempSync(join(tmpdir(), 'intake-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const text = lines.map((line) => (typeof line === 'string' ? line : JSON.stringify(line)));
  writeFileSync(join(root, 'applications.jsonl'), text.join('\n') + '\n');
  const outputDir = join(root, 'out');
  runPipeline({ inputDir: root, outputDir });
  return (file) => readFileSync(join(outputDir, file), 'utf8');
}

/** A usable application; pass fields to override. */
function application(id, { applicant, ...fields } = {}) {
  return {
    application_id: id,
    submitted_at: '2026-11-10T10:00:00+05:30',
    applicant: { name: 'Asha Rao', email: 'asha@example.com', phone: '+917000000001', ...applicant },
    requested_areas: ['WOOD'],
    ...fields,
  };
}

test('an unparseable or non-object line is a rejected line, and reading carries on', (t) => {
  const read = run(t, ['{"application_id": ', '[1, 2]', 'null', '', application('APP-1')]);

  assert.equal(
    read('rejected.csv'),
    'line_number,application_id,reason\n' +
      '1,,not valid JSON\n' +
      '2,,not a JSON object\n' +
      '3,,not a JSON object\n' +
      '4,,blank line\n',
  );
});

test('a line missing a required field is a rejected line naming what is missing', (t) => {
  const read = run(t, [
    application(undefined),
    application('APP-2', { applicant: { name: '  ​ ' } }),
    application('APP-3', { applicant: { email: '', phone: null } }),
    application('APP-4', { requested_areas: [] }),
    application('APP-5', { requested_areas: 'WOOD' }),
    { application_id: 'APP-6', applicant: 'Asha' },
  ]);

  assert.equal(
    read('rejected.csv'),
    'line_number,application_id,reason\n' +
      '1,,missing application_id\n' +
      '2,APP-2,missing applicant name\n' +
      '3,APP-3,missing email and phone\n' +
      '4,APP-4,missing requested areas\n' +
      '5,APP-5,missing requested areas\n' +
      '6,APP-6,missing applicant name; missing email and phone; missing requested areas\n',
  );
});

test('one contact method is enough, and other bad values do not reject', (t) => {
  const read = run(t, [
    application('APP-1', { applicant: { email: undefined } }),
    application('APP-2', { applicant: { phone: undefined, date_of_birth: 'soon' } }),
    application('APP-3', { applicant: { email: '', phone: 7000000001 } }),
    application('APP-4', { submitted_at: 'yesterday', availability: 7, requested_areas: ['NOPE'] }),
  ]);

  assert.equal(read('rejected.csv'), 'line_number,application_id,reason\n');
});

test('a reused application_id keeps the first occurrence and says whether the line was identical', (t) => {
  const first = application('APP-1');
  const reordered = Object.fromEntries(Object.entries(first).reverse());
  const read = run(t, [first, reordered, application('APP-1', { requested_areas: ['ELEC'] })]);

  assert.equal(
    read('rejected.csv'),
    'line_number,application_id,reason\n' +
      '2,APP-1,application_id already used on line 1 (identical content)\n' +
      '3,APP-1,application_id already used on line 1 (different content)\n',
  );
});

test('a rejected line does not take up its application_id', (t) => {
  const read = run(t, [application('APP-1', { requested_areas: [] }), application('APP-1')]);

  assert.equal(
    read('rejected.csv'),
    'line_number,application_id,reason\n1,APP-1,missing requested areas\n',
  );
});

test('CSV values containing commas, quotes or newlines are quoted', (t) => {
  const read = run(t, [application('APP,"1"\nx', { requested_areas: [] })]);

  assert.equal(
    read('rejected.csv'),
    'line_number,application_id,reason\n1,"APP,""1""\nx",missing requested areas\n',
  );
});

test('the latest submission from an applicant replaces the earlier ones', (t) => {
  const read = run(t, [
    application('APP-2', { submitted_at: '2026-11-20T10:00:00+05:30' }),
    application('APP-1', { submitted_at: '2026-11-10T10:00:00+05:30' }),
    application('APP-3', { submitted_at: '2026-11-15T10:00:00+05:30' }),
  ]);

  assert.equal(read('superseded.csv'), 'application_id,replaced_by\nAPP-1,APP-2\nAPP-3,APP-2\n');
});

test('the same applicant means a matching name and a matching email or phone', (t) => {
  const asha = { name: 'Asha Rao', email: 'asha@example.com', phone: '+91 70000-00001' };
  const read = run(t, [
    application('APP-1', { applicant: asha }),
    // Same name and email, typed differently, with a new phone.
    application('APP-2', {
      applicant: { name: '  ASHA​   ｒａｏ ', email: 'Asha@Example.com ', phone: '7000000099' },
    }),
    // A family member sharing both contacts.
    application('APP-3', { applicant: { ...asha, name: 'Vik Rao' } }),
    // A namesake with neither contact.
    application('APP-4', { applicant: { name: 'Asha Rao', email: 'other@example.com', phone: '' } }),
  ]);

  assert.equal(read('superseded.csv'), 'application_id,replaced_by\nAPP-1,APP-2\n');
});

test('phones match on their last 10 digits, and missing contacts never match', (t) => {
  const noEmail = (name, phone) => ({ applicant: { name, email: '', phone } });
  const noPhone = (name, email) => ({ applicant: { name, email, phone: '' } });
  const read = run(t, [
    application('APP-1', noEmail('Ben Das', '+91 70000 00002')),
    application('APP-2', noEmail('Ben Das', '07000000002')),
    application('APP-3', noEmail('Cara Sen', 'n/a')),
    application('APP-4', noEmail('Cara Sen', 'none')),
    application('APP-5', noPhone('Cara Sen', 'cara@example.com')),
  ]);

  assert.equal(read('superseded.csv'), 'application_id,replaced_by\nAPP-1,APP-2\n');
});

test('matching is transitive across a chain of shared contacts', (t) => {
  const dev = (email, phone) => ({ applicant: { name: 'Dev Nair', email, phone } });
  const read = run(t, [
    application('APP-1', dev('dev@example.com', '7000000003')),
    application('APP-2', dev('dev@new.example.com', '7000000004')),
    application('APP-3', dev('dev@new.example.com', '7000000003')),
  ]);

  assert.equal(read('superseded.csv'), 'application_id,replaced_by\nAPP-1,APP-3\nAPP-2,APP-3\n');
});

test('latest means the latest instant, and a tie goes to the later line', (t) => {
  const named = (name) => ({ applicant: { name } });
  const read = run(t, [
    // 12:00+05:30 is 06:30Z, so the 07:00Z line is later although its clock time reads earlier.
    application('APP-1', { ...named('Eli'), submitted_at: '2026-11-10T07:00:00Z' }),
    application('APP-2', { ...named('Eli'), submitted_at: '2026-11-10T12:00:00+05:30' }),
    application('APP-3', { ...named('Fay'), submitted_at: '2026-11-10T12:00:00+05:30' }),
    application('APP-4', { ...named('Fay'), submitted_at: '2026-11-10T06:30:00Z' }),
  ]);

  assert.equal(read('superseded.csv'), 'application_id,replaced_by\nAPP-2,APP-1\nAPP-3,APP-4\n');
});

test('a submission time that gives no instant counts as earlier than any that does', (t) => {
  const named = (name) => ({ applicant: { name } });
  const read = run(t, [
    application('APP-1', { ...named('Gia'), submitted_at: '2026-11-10T10:00:00+05:30' }),
    application('APP-2', { ...named('Gia'), submitted_at: 'yesterday' }),
    application('APP-3', { ...named('Gia'), submitted_at: '2026-11-30T10:00:00' }), // no offset
    // With no readable time at all, the later line wins.
    application('APP-4', { ...named('Hal'), submitted_at: undefined }),
    application('APP-5', { ...named('Hal'), submitted_at: 12 }),
  ]);

  assert.equal(
    read('superseded.csv'),
    'application_id,replaced_by\nAPP-2,APP-1\nAPP-3,APP-1\nAPP-4,APP-5\n',
  );
});

test('a byte order mark and Windows line endings do not reject lines', (t) => {
  const read = run(t, [`﻿${JSON.stringify(application('APP-1'))}\r`, '{\r']);

  assert.equal(read('rejected.csv'), 'line_number,application_id,reason\n2,,not valid JSON\n');
});
