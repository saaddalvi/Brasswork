import { parseArgs } from 'node:util';
import { runPipeline, runPipelineWithModel } from './pipeline.js';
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

const PROGRESS_EVERY = 10; // drafts

async function draftAndWrite({ input, output, offline }) {
  const folders = { inputDir: input, outputDir: output };
  if (offline) return runPipeline(folders);
  return runPipelineWithModel({
    ...folders,
    model: modelSettings(process.env),
    onFailure: (applicationId, reason) =>
      console.error(`${applicationId}: used the offline draft (${reason})`),
    onProgress: (done, total) => {
      if (done % PROGRESS_EVERY === 0 || done === total) console.error(`Drafted ${done} of ${total}`);
    },
  });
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
