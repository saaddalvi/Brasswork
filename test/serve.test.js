import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { application, pipelineFolders } from './helpers.js';

const SERVE = fileURLToPath(new URL('../src/serve.js', import.meta.url));

/** Starts the command in a folder on a free port. Resolves to what it prints and the app's address. */
function serve(t, cwd, args = []) {
  const child = spawn(process.execPath, [SERVE, '--port', '0', ...args], { cwd });
  t.after(() => child.kill());
  return new Promise((resolve, reject) => {
    let printed = '';
    child.stdout.on('data', (chunk) => {
      printed += chunk;
      const url = printed.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) resolve({ url, printed });
    });
    child.stderr.on('data', (chunk) => (printed += chunk));
    child.on('exit', () => reject(new Error(printed)));
  });
}

const listed = async (url) => (await fetch(`${url}/api/applications`)).json();

test('the command serves the output folder of the folder it runs in', async (t) => {
  const { inputDir } = pipelineFolders(t, [application('A1')]);
  // `pipelineFolders` writes to `out`; the command looks for `output` unless told otherwise.
  const missing = await serve(t, inputDir);
  assert.match(missing.printed, /Missing from output/);
  assert.match((await listed(missing.url)).error, /npm run pipeline/);

  const pointed = await serve(t, inputDir, ['--output', 'out']);
  assert.equal((await listed(pointed.url)).applications[0].application_id, 'A1');
});

test('the command refuses a port that is not a port number', async (t) => {
  const { inputDir } = pipelineFolders(t, [application('A1')]);

  await assert.rejects(serve(t, inputDir, ['--port', 'eighty']), /--port/);
  await assert.rejects(serve(t, inputDir, ['--output=']), /--output/);
});
