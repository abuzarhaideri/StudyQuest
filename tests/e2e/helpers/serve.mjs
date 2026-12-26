/**
 * Builds the web app and runs the whole site as in production: one Worker on the
 * Workers runtime, with a new, empty local database.
 *   node serve.mjs <port>
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [port] = process.argv.slice(2);
const root = fileURLToPath(new URL('../../../', import.meta.url));
const apiDir = join(root, 'apps/api');
const wrangler = join(
  dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),
  'bin/wrangler.js',
);
const state = mkdtempSync(join(tmpdir(), 'studyquest-e2e-'));
process.on('exit', () => rmSync(state, { recursive: true, force: true }));

const env = {
  ...process.env,
  CI: '1',
  WRANGLER_SEND_METRICS: 'false',
  // Wins over an address in a developer's own .env.local.
  NEXT_PUBLIC_API_BASE_URL: '/',
};
function run(command, args, cwd) {
  const { status } = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}

run('npm', ['run', 'build', '--workspace', '@studyquest/web'], root);
const migrate = ['d1', 'migrations', 'apply', 'studyquest', '--local'];
run(process.execPath, [wrangler, ...migrate, '--persist-to', state], apiDir);

const vars = {
  SESSION_SECRET: randomBytes(32).toString('hex'),
  PASSWORD_SECRET: randomBytes(32).toString('hex'),
  ALLOWED_ORIGINS: '',
  ENVIRONMENT: 'development',
};
const server = spawn(
  process.execPath,
  [
    ...[wrangler, 'dev', '--port', port, '--persist-to', state],
    ...Object.entries(vars).flatMap(([name, value]) => ['--var', `${name}:${value}`]),
  ],
  { cwd: apiDir, env, stdio: 'inherit' },
);
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
