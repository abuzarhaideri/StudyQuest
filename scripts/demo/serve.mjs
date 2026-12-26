/**
 * Runs the exported site with a fictional student in it, for looking around:
 *   npm run demo
 * Everything it needs is made in a temporary directory, which goes away with it. The port
 * is 8790 or DEMO_PORT.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const port = Number(process.env.DEMO_PORT || 8790);
const address = `http://localhost:${port}`;
const demoDir = fileURLToPath(new URL('./', import.meta.url));
const root = join(demoDir, '../..');
const exportedSite = join(root, 'apps/web/out');

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  fail('DEMO_PORT must be a port number.');
}
if (port === 3000 || port === 8787) {
  // Opening the demo empties the browser's storage of its address.
  fail('That address belongs to the real app and its data. Choose another port.');
}
if (!existsSync(join(exportedSite, 'index.html'))) {
  fail('There is no exported site in apps/web/out yet. Run "npm run build" first.');
}
if (!(await isFree(port))) {
  fail(`Port ${port} is in use. Choose another one: DEMO_PORT=8792 npm run demo`);
}

const require = createRequire(import.meta.url);
const wranglerPackage = require.resolve('wrangler/package.json');
const wrangler = join(dirname(wranglerPackage), 'bin/wrangler.js');
// esbuild comes with wrangler and is not a dependency of this repository itself.
const { build, stop } = createRequire(wranglerPackage)('esbuild');

const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const temp = mkdtempSync(join(tmpdir(), 'studyquest-demo-'));
process.on('exit', () => {
  // With retries, because a database that is still shutting down may add files.
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
/**
 * What runs at the moment; it has to end before its files are removed. It is `detached`,
 * because the terminal would otherwise signal wrangler's wrapper itself, and closing the
 * terminal kills that before it can stop the rest.
 */
let child = null;
let stopping = false;
for (const signal of signals) {
  process.on(signal, () => {
    stopping = true;
    if (child) child.kill('SIGTERM');
    else process.exit(0);
  });
}

console.log('Preparing the demo…');
const site = join(temp, 'site');
const state = join(temp, 'state');
const config = join(temp, 'wrangler.toml');
const secrets = {
  SESSION_SECRET: randomBytes(32).toString('hex'),
  PASSWORD_SECRET: randomBytes(32).toString('hex'),
};
const env = {
  ...process.env,
  CI: '1',
  WRANGLER_LOG: 'error',
  WRANGLER_SEND_METRICS: 'false',
};

writeFileSync(config, demoConfig());
await buildFiles();
await migrateDatabase();
await startServer();
console.log(`
The demo is ready:  ${address}/demo.html
Open that address again to start over with data up to that moment. Stop the demo with Ctrl+C.
`);

function isFree(candidate) {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(candidate, 'localhost', () => probe.close(() => resolve(true)));
  });
}

/**
 * The API's configuration with other paths. It lies in the temporary directory because
 * wrangler reads .dev.vars and writes .wrangler next to it.
 */
function demoConfig() {
  const changes = {
    name: 'studyquest-demo',
    main: join(demoDir, 'worker.ts'),
    directory: site,
    migrations_dir: join(root, 'database/migrations'),
  };
  let text = readFileSync(join(root, 'apps/api/wrangler.toml'), 'utf8');
  for (const [key, value] of Object.entries(changes)) {
    const line = new RegExp(`^${key} = .*$`, 'm');
    if (!line.test(text)) throw new Error(`apps/api/wrangler.toml has no "${key}".`);
    text = text.replace(line, () => `${key} = ${JSON.stringify(value)}`);
  }
  return text;
}

async function buildFiles() {
  cpSync(exportedSite, site, { recursive: true });
  cpSync(join(demoDir, 'demo.html'), join(site, 'demo.html'));
  await build({
    entryPoints: [join(demoDir, 'page.ts')],
    outfile: join(site, 'demo.js'),
    bundle: true,
    format: 'esm',
  });
  await stop();
}

async function migrateDatabase() {
  const migration = spawn(
    process.execPath,
    [
      ...[wrangler, 'd1', 'migrations', 'apply', 'studyquest', '--local'],
      ...['--config', config, '--persist-to', state],
    ],
    { cwd: temp, env, detached: true, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  child = migration;
  let output = '';
  migration.stdout.setEncoding('utf8').on('data', (text) => (output += text));
  const [status] = await once(migration, 'close');
  child = null;
  if (stopping) process.exit(0);
  if (status !== 0) fail(`${output}\nThe demo database could not be created.`);
}

async function startServer() {
  const vars = { ...secrets, ALLOWED_ORIGINS: '', ENVIRONMENT: 'development' };
  const server = spawn(
    process.execPath,
    [
      ...[wrangler, 'dev', '--config', config, '--port', port, '--persist-to', state],
      ...Object.entries(vars).flatMap(([name, value]) => ['--var', `${name}:${value}`]),
    ],
    { cwd: temp, env, detached: true, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  child = server;
  server.on('exit', (code) => process.exit(code ?? 0));
  for (let attempt = 0; attempt < 120; attempt++) {
    const response = await fetch(`${address}/health`).catch(() => null);
    if (response?.ok) return;
    await sleep(500);
  }
  server.kill();
  throw new Error('The demo server did not start within a minute.');
}
