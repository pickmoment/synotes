import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const {
  values: { mode },
} = parseArgs({ options: { mode: { type: 'string', default: 'production' } } });
const cwd = fileURLToPath(new URL('../', import.meta.url));
const env = { ...process.env, SYNOTES_BUILD_MODE: mode };
const { resolve } = createRequire(import.meta.url);

const commands = [
  [resolve('typescript/bin/tsc'), '--noEmit'],
  ['--test', 'tests/*.test.ts'],
  [
    fileURLToPath(new URL('./bin/vite.js', import.meta.resolve('vite/package.json'))),
    'build',
    '--mode',
    mode,
  ],
  [resolve('@playwright/test/cli'), 'test'],
];

for (const args of commands) {
  const { status, error, signal } = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit' });
  if (status !== 0) {
    if (error) console.error(error.message);
    if (signal) console.error(`${args[0]} stopped with ${signal}`);
    process.exit(status ?? 1);
  }
}
