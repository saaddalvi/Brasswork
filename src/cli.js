import { parseArgs } from 'node:util';
import { runPipeline } from './pipeline.js';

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

/** Throws unless drafting can go ahead. */
function checkDrafting(offline, env) {
  if (offline) return;
  const missing = SETTINGS.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Set ${missing.join(' and ')}, or run with --offline`);
  }
  throw new Error('Model drafting is not built yet; run with --offline');
}

try {
  const { input, output, offline } = readArguments(process.argv.slice(2));
  checkDrafting(offline, process.env);
  const counts = runPipeline({ inputDir: input, outputDir: output });
  console.log(
    `Wrote ${counts.drafts} drafts to ${output} ` +
      `(${counts.rejected} rejected lines, ${counts.superseded} superseded applications).`,
  );
} catch (error) {
  console.error(`${error.message}\n${USAGE}`);
  process.exitCode = 1;
}
