import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const {
  values: { mode },
} = parseArgs({ options: { mode: { type: 'string', default: 'production' } } });
const cwd = fileURLToPath(new URL('../', import.meta.url));
const env = { ...process.env, SYNOTES_BUILD_MODE: mode };

const commands = [
  ['node_modules/typescript/bin/tsc', '--noEmit'],
  ['--test', 'tests/*.test.ts'],
  ['node_modules/vite/bin/vite.js', 'build', '--mode', mode],
  ['node_modules/@playwright/test/cli.js', 'test'],
];

for (const args of commands) {
  const { status, error, signal } = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit' });
  if (status !== 0) {
    if (error) console.error(error.message);
    if (signal) console.error(`${args[0]} stopped with ${signal}`);
    process.exit(status ?? 1);
  }
}
