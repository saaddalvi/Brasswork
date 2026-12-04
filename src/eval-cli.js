import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runEval } from './evaluate.js';
import { modelSettings } from './settings.js';

const USAGE = 'Usage: npm run eval -- [--offline] [--data <data folder>] [--output <output folder>]';
const PROGRESS_EVERY = 10; // drafts

try {
  const { values } = parseArgs({
    options: {
      data: { type: 'string', default: 'data' },
      output: { type: 'string', default: 'output' },
      offline: { type: 'boolean', default: false },
    },
  });
  const counts = await runEval({
    dataDir: values.data,
    outputDir: values.output,
    model: values.offline ? null : modelSettings(process.env),
    onFailure: (sampleId, reason) => console.error(`${sampleId}: used the offline draft (${reason})`),
    onProgress: (done, total) => {
      if (done % PROGRESS_EVERY === 0 || done === total) console.error(`Drafted ${done} of ${total}`);
    },
  });
  const fallbacks = counts.fallbacks
    ? ` ${counts.fallbacks} of ${counts.drafts} drafts were offline fallbacks, which are not counted as the model's.`
    : '';
  console.log(`Wrote ${join(values.output, 'eval.md')}.${fallbacks}`);
} catch (error) {
  console.error(`${error.message}\n${USAGE}`);
  process.exitCode = 1;
}
