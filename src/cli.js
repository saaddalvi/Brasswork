import { parseArgs } from 'node:util';
import { runPipeline, runPipelineWithModel } from './pipeline.js';

const USAGE = 'Usage: npm run pipeline -- --input <data folder> --output <output folder> [--offline]';
const SETTINGS = ['LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY'];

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

/** The model's settings from the environment. Throws, naming them, if any is missing. */
function modelSettings(env) {
  const missing = SETTINGS.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Set ${missing.join(' and ')}, or run with --offline`);
  }
  return { baseUrl: env.LLM_BASE_URL, model: env.LLM_MODEL, apiKey: env.LLM_API_KEY };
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
