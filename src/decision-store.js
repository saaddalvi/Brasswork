import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';

const FILE = 'decisions.db';

// `sequence` is the order of recording. The clock can be changed, so it does not settle the order.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS decisions (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id TEXT NOT NULL,
    decided_at TEXT NOT NULL,
    reviewer TEXT NOT NULL,
    decision TEXT NOT NULL,
    reason TEXT NOT NULL,
    note TEXT NOT NULL
  )`;

const COLUMNS = ['application_id', 'decided_at', 'reviewer', 'decision', 'reason', 'note'];

/**
 * The staff's decisions, kept in `stateDir`, which is made if need be. The history is append-only:
 * nothing here changes or removes an entry.
 */
export function openDecisionStore(stateDir) {
  mkdirSync(stateDir, { recursive: true });
  const database = new Database(join(stateDir, FILE));
  database.exec(SCHEMA);
  const insert = database.prepare(
    `INSERT INTO decisions (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map((name) => `@${name}`)})`,
  );
  const select = database.prepare(`SELECT ${COLUMNS.join(', ')} FROM decisions ORDER BY sequence`);
  return {
    /** Adds one entry, given as an object keyed by column name. */
    add: (entry) => insert.run(entry),
    /** Every entry, oldest first. */
    all: () => select.all(),
    close: () => database.close(),
  };
}
