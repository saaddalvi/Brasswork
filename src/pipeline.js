import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitSuperseded } from './applicants.js';
import { toCsv } from './csv.js';
import { readApplications } from './read.js';

/** Reads the data folder and writes the pipeline's files to the output folder. */
export function runPipeline({ inputDir, outputDir }) {
  const text = readFileSync(join(inputDir, 'applications.jsonl'), 'utf8');
  const { applications, rejected } = readApplications(text);
  const { superseded } = splitSuperseded(applications);

  mkdirSync(outputDir, { recursive: true });
  const write = (file, columns, rows) => writeFileSync(join(outputDir, file), toCsv(columns, rows));
  write('rejected.csv', ['line_number', 'application_id', 'reason'], rejected);
  write('superseded.csv', ['application_id', 'replaced_by'], superseded);
}
