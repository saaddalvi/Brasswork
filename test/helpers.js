import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runPipeline } from '../src/pipeline.js';

export const AREAS = JSON.parse(readFileSync(new URL('../data/areas.json', import.meta.url), 'utf8'));

/**
 * Runs the pipeline on the given input lines and returns a reader for its output files.
 * The areas file is the supplied one, with any top-level fields in `areas` replaced.
 */
export function run(t, lines, areas = {}) {
  const root = mkdtempSync(join(tmpdir(), 'intake-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const text = lines.map((line) => (typeof line === 'string' ? line : JSON.stringify(line)));
  writeFileSync(join(root, 'applications.jsonl'), text.join('\n') + '\n');
  writeFileSync(join(root, 'areas.json'), JSON.stringify({ ...AREAS, ...areas }));
  const outputDir = join(root, 'out');
  runPipeline({ inputDir: root, outputDir });
  return (file) => readFileSync(join(outputDir, file), 'utf8');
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
