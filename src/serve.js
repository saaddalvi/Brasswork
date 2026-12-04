import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { OutputError, readReview } from './review-data.js';
import { startServer } from './server.js';

const USAGE = 'Usage: npm start -- [--output <output folder>] [--state <decisions folder>] [--port <number>]';
const WEB_DIR = fileURLToPath(new URL('../dist', import.meta.url)); // where `npm start` builds

function readArguments(args) {
  const { values } = parseArgs({
    args,
    options: {
      output: { type: 'string', default: 'output' },
      state: { type: 'string', default: 'state' },
      port: { type: 'string', default: '3000' },
    },
  });
  if (!values.output) throw new Error('--output needs a folder');
  if (!values.state) throw new Error('--state needs a folder');
  if (!/^\d+$/.test(values.port) || Number(values.port) > 65535) {
    throw new Error('--port must be a number up to 65535');
  }
  return { outputDir: values.output, stateDir: values.state, port: Number(values.port) };
}

/** Says at once if the folder cannot be shown. The app starts anyway and says the same. */
function warnAboutOutput(outputDir) {
  try {
    readReview(outputDir);
  } catch (error) {
    if (!(error instanceof OutputError)) throw error;
    console.log(error.message);
  }
}

try {
  const { outputDir, stateDir, port } = readArguments(process.argv.slice(2));
  const server = await startServer({ outputDir, stateDir, webDir: WEB_DIR, port });
  warnAboutOutput(outputDir);
  console.log(
    `Review app for ${outputDir}, with decisions kept in ${stateDir}: ` +
      `http://127.0.0.1:${server.address().port} (Ctrl+C stops it)`,
  );
} catch (error) {
  const message =
    error.code === 'EADDRINUSE' ? `${error.message}. Choose another with --port.` : error.message;
  console.error(`${message}\n${USAGE}`);
  process.exitCode = 1;
}
