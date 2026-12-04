import { parseArgs } from 'node:util';
import { runPipeline, runPipelineWithModel } from './pipeline.js';
import { progress } from './progress.js';
import { modelSettings } from './settings.js';

const USAGE = 'Usage: npm run pipeline -- --input <data folder> --output <output folder> [--offline]';

function readArguments(args) {
  const { values } = parseArgs({
    args,
    options: {
      input: { type: 'string' },
      output: { type: 'string' },
      offline: { type: 'boolean', default: false },
    },
  });
  if (!values.input || !values.output) throw new Error('--input and --output are required');
  return values;
}

async function draftAndWrite({ input, output, offline }) {
  const folders = { inputDir: input, outputDir: output };
  if (offline) return runPipeline(folders);
  return runPipelineWithModel({ ...folders, model: modelSettings(process.env), ...progress });
}

try {
  const options = readArguments(process.argv.slice(2));
  const counts = await draftAndWrite(options);
  const fallbacks = counts.fallbacks
    ? `, ${counts.fallbacks} of them offline because the model gave no usable draft`
    : '';
  console.log(
    `Wrote ${counts.drafts} drafts to ${options.output}${fallbacks} ` +
      `(${counts.rejected} rejected lines, ${counts.superseded} superseded applications).`,
  );
} catch (error) {
  console.error(`${error.message}\n${USAGE}`);
  process.exitCode = 1;
}
