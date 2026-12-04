import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREAS, application, run } from './helpers.js';

/** The rule_checks.csv rows, without the header, for one check. */
function rows(readOutput, check) {
  const lines = readOutput('rule_checks.csv').trimEnd().split('\n').slice(1);
  return lines.filter((line) => line.split(',')[2] === check);
}

test('a closed or unknown area fails area_open and gets no other rows', (t) => {
  const readOutput = run(t, [application('APP-1', { requested_areas: ['LASER', 'ROBOTICS'] })]);

  assert.equal(
    readOutput('rule_checks.csv'),
    'application_id,area_id,check,result,detail\n' +
      'APP-1,LASER,area_open,fail,area is closed until 2027-02-15\n' +
      'APP-1,ROBOTICS,area_open,fail,unknown area\n',
  );
});

test('an open area passes area_open, once however often it is requested', (t) => {
  const readOutput = run(t, [application('APP-1', { requested_areas: ['WOOD', ' WOOD ', '', null] })]);

  assert.deepEqual(rows(readOutput, 'area_open'), ['APP-1,WOOD,area_open,pass,area is open']);
});

test('a requested area that is not text is still reported, as unknown', (t) => {
  const deep = '['.repeat(100000) + ']'.repeat(100000);
  const line = JSON.stringify(application('APP-1', { requested_areas: ['WOOD', 7, 'DEEP'] }));
  const readOutput = run(t, [line.replace('"DEEP"', deep)]);

  assert.deepEqual(rows(readOutput, 'area_open'), [
    'APP-1,WOOD,area_open,pass,area is open',
    'APP-1,7,area_open,fail,unknown area',
    'APP-1,(not text),area_open,fail,unknown area',
  ]);
});

test('only current applications are checked, in line order', (t) => {
  const named = (name) => ({ applicant: { name } });
  const readOutput = run(t, [
    application('APP-1', named('Ana')),
    application('APP-2', named('Bo')),
    application('APP-3', { ...named('Ana'), submitted_at: '2026-11-20T10:00:00+05:30' }),
    application('APP-4', { requested_areas: [] }),
  ]);

  assert.deepEqual(
    rows(readOutput, 'area_open').map((row) => row.split(',')[0]),
    ['APP-2', 'APP-3'],
  );
});

/** The `result,detail` of the one `check` row for an application to WOOD (16, guardian below 18). */
function checkWood(t, check, fields, areas) {
  const [row] = rows(run(t, [application('APP-1', fields)], areas), check);
  return row.replace(`APP-1,WOOD,${check},`, '');
}

const born = (date_of_birth, stated_age) => ({ applicant: { date_of_birth, stated_age } });
const GUARDIAN = { guardian: { name: 'Mira Rao', relationship: 'parent' } };

test('age is judged in whole years on as_of', (t) => {
  assert.equal(checkWood(t, 'age', born('2008-12-01')), 'pass,age 18');
  assert.equal(
    checkWood(t, 'age', born('2008-12-02')),
    'fail,age 17 is under 18 and no guardian is named; ask for one',
  );
  assert.equal(checkWood(t, 'age', { ...born('2010-12-01'), ...GUARDIAN }), 'pass,age 16 with a named guardian');
  assert.equal(checkWood(t, 'age', { ...born('2010-12-02'), ...GUARDIAN }), 'fail,age 15 is under the minimum of 16');
});

test('a guardian counts only if named', (t) => {
  for (const guardian of [null, {}, { name: ' ​ ' }, 'yes']) {
    assert.match(checkWood(t, 'age', { ...born('2009-06-01'), guardian }), /^fail,.*ask for one$/);
  }
});

test('someone born on 29 February has their birthday on 1 March in other years', (t) => {
  const dob = born('2008-02-29');

  assert.match(checkWood(t, 'age', dob, { as_of: '2026-02-28' }), /^fail,age 17 /);
  assert.equal(checkWood(t, 'age', dob, { as_of: '2026-03-01' }), 'pass,age 18');
});

test('a missing or invalid date of birth makes age unclear', (t) => {
  const expected = 'unclear,date of birth is missing or invalid';
  for (const dob of [undefined, '', 'soon', '01/02/2000', '2001-02-29', '2027-01-01', '1899-01-01', 2000]) {
    assert.equal(checkWood(t, 'age', born(dob, 30)), expected, String(dob));
  }
});

test('a disagreeing stated age matters only if it changes the result', (t) => {
  assert.equal(
    checkWood(t, 'age', born('1996-01-01', 45)),
    'pass,age 30; stated age 45 disagrees with date of birth but gives the same result',
  );
  assert.equal(
    checkWood(t, 'age', born('2016-01-01', '17')),
    'fail,age 10 is under the minimum of 16; stated age 17 disagrees with date of birth but gives the same result',
  );
  assert.equal(
    checkWood(t, 'age', born('1996-01-01', 15)),
    'unclear,date of birth gives age 30 but stated age is 15',
  );
});

test('a stated age that agrees or is absent changes nothing', (t) => {
  for (const stated of [30, '30', undefined, null, '']) {
    assert.equal(checkWood(t, 'age', born('1996-01-01', stated)), 'pass,age 30', String(stated));
  }
});

test('a stated age that cannot be read is pointed out without changing the result', (t) => {
  for (const stated of ['thirty', '15 years', 15.5, -4, {}]) {
    assert.equal(
      checkWood(t, 'age', born('1996-01-01', stated)),
      'pass,age 30; stated age cannot be read',
      JSON.stringify(stated),
    );
  }
});

const done = (...dates) => ({
  inductions: dates.map((completed_on) => ({ induction: 'IND-WOOD', completed_on })),
});

test('an induction is valid up to and including its first anniversary', (t) => {
  assert.equal(checkWood(t, 'induction', done('2026-12-01')), 'pass,IND-WOOD completed 2026-12-01');
  assert.equal(checkWood(t, 'induction', done('2025-12-01')), 'pass,IND-WOOD completed 2025-12-01');
  assert.equal(checkWood(t, 'induction', done('2025-11-30')), 'fail,IND-WOOD completed 2025-11-30 has expired');
});

test('an induction completed on 29 February expires after 28 February', (t) => {
  const leap = done('2024-02-29');

  assert.match(checkWood(t, 'induction', leap, { as_of: '2025-02-28' }), /^pass,/);
  assert.match(checkWood(t, 'induction', leap, { as_of: '2025-03-01' }), /^fail,/);
});

test('without the induction the area needs, induction fails', (t) => {
  const other = { inductions: [{ induction: 'IND-ELEC', completed_on: '2026-11-01' }, null] };
  for (const fields of [{}, { inductions: [] }, { inductions: null }, other]) {
    assert.equal(checkWood(t, 'induction', fields), 'fail,no IND-WOOD on record');
  }
});

test('an induction with an unreadable or future date is unclear', (t) => {
  assert.equal(checkWood(t, 'induction', done('2026-12-02')), 'unclear,IND-WOOD completion date 2026-12-02 is in the future');
  for (const date of [undefined, 'last May', '2026-02-30']) {
    assert.equal(checkWood(t, 'induction', done(date)), 'unclear,IND-WOOD completion date cannot be read', String(date));
  }
  for (const inductions of ['woodshop, last May', ['IND-WOOD']]) {
    assert.equal(checkWood(t, 'induction', { inductions }), 'unclear,the inductions list cannot be read');
  }
});

test('any one valid induction passes, and an unclear date outweighs an expired one', (t) => {
  assert.match(checkWood(t, 'induction', done('2020-01-01', 'soon', '2026-06-01')), /^pass,.*2026-06-01$/);
  assert.match(checkWood(t, 'induction', done('2020-01-01', 'soon')), /^unclear,/);
  assert.equal(checkWood(t, 'induction', done('2024-01-01', '2020-01-01')), 'fail,IND-WOOD completed 2024-01-01 has expired');
});

// WOOD is open Tue 18:00-21:00 and Sat 10:00-16:00, Asia/Kolkata.
const available = (windows, timezone = 'Asia/Kolkata', notes = '') => ({
  availability: { timezone, windows, notes },
});
const slot = (day, from, to) => ({ day, from, to });

test('one window overlapping one slot by 60 minutes passes', (t) => {
  assert.equal(
    checkWood(t, 'availability', available([slot('Mon', '09:00', '10:00'), slot('Tue', '20:00', '23:00')])),
    'pass,window Tue 20:00-23:00 overlaps an open slot by at least 60 minutes',
  );
  assert.equal(
    checkWood(t, 'availability', available([slot('Tue', '20:01', '23:00')])),
    'fail,no window overlaps an open slot by at least 60 minutes',
  );
  // Two shorter overlaps do not add up.
  assert.match(
    checkWood(t, 'availability', available([slot('Sat', '09:30', '10:30'), slot('Sat', '15:30', '17:00')])),
    /^fail,/,
  );
});

test('windows are converted to the slot time zone', (t) => {
  // London is on UTC+0 in the week of 1 December: Sat 05:00-06:00 is 10:30-11:30 in Kolkata.
  assert.match(checkWood(t, 'availability', available([slot('Sat', '05:00', '06:00')], 'Europe/London')), /^pass,/);
  assert.match(checkWood(t, 'availability', available([slot('Sat', '09:00', '16:00')], 'Europe/London')), /^pass,/);
  assert.match(checkWood(t, 'availability', available([slot('Sat', '09:31', '16:00')], 'Europe/London')), /^fail,/);
  assert.match(checkWood(t, 'availability', available([slot('Sat', '11:00', '13:00')], 'Europe/London')), /^fail,/);
  // Friday evening in Los Angeles is Saturday morning in Kolkata.
  assert.match(checkWood(t, 'availability', available([slot('Fri', '21:00', '22:00')], 'America/Los_Angeles')), /^pass,/);
});

test('the conversion uses the offsets in force in the week of as_of', (t) => {
  // London is on UTC+1 in July: Sat 05:00-06:00 is 09:30-10:30 in Kolkata, only 30 minutes of the slot.
  const window = available([slot('Sat', '05:00', '06:00')], 'Europe/London');

  assert.match(checkWood(t, 'availability', window, { as_of: '2026-07-01' }), /^fail,/);
});

test('a window may cross midnight, including from the end of the week to its start', (t) => {
  // Friday night into Saturday morning.
  assert.match(checkWood(t, 'availability', available([slot('Fri', '22:00', '11:00')])), /^pass,/);
  assert.match(checkWood(t, 'availability', available([slot('Fri', '22:00', '10:59')])), /^fail,/);
  assert.match(checkWood(t, 'availability', available([slot('Tue', '20:00', '00:00')])), /^pass,/);
  assert.match(checkWood(t, 'availability', available([slot('Tue', '17:00', '24:00')])), /^pass,/);
  // Mon 00:00-02:00 in Kiritimati (UTC+14) is Sun 15:30-17:30 in Kolkata, across the week boundary.
  const sundayOnly = { areas: [{ ...AREAS.areas[0], open_slots: [['Sun', '14:00', '18:00']] }] };
  const early = available([slot('Mon', '00:00', '02:00')], 'Pacific/Kiritimati');
  assert.match(checkWood(t, 'availability', early, sundayOnly), /^pass,/);
});

test('availability with a missing or unknown time zone, or only a note, is unclear', (t) => {
  const windows = [slot('Sat', '10:00', '16:00')];
  // Abbreviations are ambiguous: Node reads "BST" as Dhaka time and "IST" is used for three zones.
  for (const timezone of [null, '', 'Mars/Olympus', '+05:30', 'BST', 'IST', 5]) {
    assert.equal(
      checkWood(t, 'availability', available(windows, timezone)),
      'unclear,time zone is missing or unknown',
      String(timezone),
    );
  }
  assert.equal(
    checkWood(t, 'availability', available([], null, 'weekday evenings')),
    'unclear,no windows; only a note to read',
  );
});

test('no windows and no note fails', (t) => {
  for (const fields of [{}, { availability: null }, available([]), available(undefined, null, '  ')]) {
    assert.equal(checkWood(t, 'availability', fields), 'fail,no availability given');
  }
});

test('a malformed window makes availability unclear unless another window passes', (t) => {
  const bad = [
    slot('Caturday', '10:00', '16:00'),
    slot('Sat', 'morning', '16:00'),
    slot('Sat', '10:00', '25:00'),
    slot('Sat', '10:75', '16:00'),
    slot('Sat', '10:00', '10:00'),
    null,
  ];
  for (const window of bad) {
    assert.equal(
      checkWood(t, 'availability', available([window, slot('Mon', '10:00', '12:00')])),
      'unclear,a window cannot be read',
      JSON.stringify(window),
    );
    assert.match(checkWood(t, 'availability', available([window, slot('Sat', '10:00', '12:00')])), /^pass,/);
  }
  for (const availability of ['weekends', [slot('Sat', '10:00', '12:00')], { notes: ['Saturdays'] }, { notes: 6 }]) {
    assert.match(checkWood(t, 'availability', { availability }), /^unclear,/, JSON.stringify(availability));
  }
  assert.match(checkWood(t, 'availability', available('Sat 10-12')), /^unclear,/);
});

test('days and times are read despite spacing, case and a full day name', (t) => {
  assert.match(checkWood(t, 'availability', available([slot(' saturday ', '9:00', ' 11:00')])), /^pass,/);
});

test('UTC is accepted as a time zone', (t) => {
  // Sat 05:00-06:00 UTC is 10:30-11:30 in Kolkata.
  assert.match(checkWood(t, 'availability', available([slot('Sat', '05:00', '06:00')], 'UTC')), /^pass,/);
});
