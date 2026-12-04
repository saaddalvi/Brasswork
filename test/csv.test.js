import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromCsv, toCsv } from '../src/csv.js';

test('rows written as CSV are read back, whatever text they hold', () => {
  const rows = [
    { id: 'A,1', note: 'two\r\nlines and "quotes"' },
    { id: '', note: '"'.repeat(5_000_000) },
  ];

  assert.deepEqual(fromCsv(toCsv(['id', 'note'], rows)), rows);
  assert.deepEqual(fromCsv(toCsv(['id'], [])), []);
});

test('a file that is empty or cut short is refused', () => {
  for (const text of ['', 'id,note\nA1,"half', 'id,note\nA1', 'id,note\nA1,x', 'id,note\n"a"b,x\n']) {
    assert.throws(() => fromCsv(text), /CSV/, JSON.stringify(text));
  }
});
