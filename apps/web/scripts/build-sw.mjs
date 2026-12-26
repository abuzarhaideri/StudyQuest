/**
 * Writes out/sw.js from scripts/sw.template.js. Run after `next build`: the list of
 * files to store and the cache name come from the exported site.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(webDir, 'out');
const buildIdPath = join(webDir, '.next/BUILD_ID');

function fail(message) {
  console.error(`build-sw: ${message}`);
  process.exit(1);
}

if (!existsSync(outDir) || !existsSync(buildIdPath)) fail('Run "next build" first.');
const buildId = readFileSync(buildIdPath, 'utf8').trim();

/** Addresses of the files below `dir`, without hidden files. */
function urlsIn(dir) {
  return readdirSync(join(outDir, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => relative(outDir, join(entry.parentPath ?? entry.path, entry.name)))
    .map((file) => `/${file.split(sep).map(encodeURIComponent).join('/')}`);
}

const pages = urlsIn('.')
  .filter((url) => url.endsWith('.html') && url !== '/404.html')
  .map((url) => url.replace(/(^\/index)?\.html$/, '') || '/')
  .sort();
for (const required of ['/', '/offline']) {
  if (!pages.includes(required)) fail(`${required} is missing in ${outDir}.`);
}
for (const page of pages) {
  const data = page === '/' ? 'index.txt' : `${page.slice(1)}.txt`;
  if (!existsSync(join(outDir, data))) fail(`${data} is missing in ${outDir}.`);
}
const assets = [
  ...urlsIn('_next/static').filter((url) => !url.endsWith('.map')),
  ...urlsIn('icons'),
  '/manifest.json',
].sort();
if (!assets.some((url) => url.startsWith(`/_next/static/${buildId}/`))) {
  fail('out/ and .next belong to different builds. Run "next build" again.');
}

const slot = "'__SW_CONFIG__'";
const template = readFileSync(join(webDir, 'scripts/sw.template.js'), 'utf8');
if (template.split(slot).length !== 2) fail(`Expected one ${slot} in the template.`);
const config = JSON.stringify({ buildId, pages, assets }, null, 2);
writeFileSync(
  join(outDir, 'sw.js'),
  template.replace(slot, () => config),
);
console.log(
  `build-sw: out/sw.js for build ${buildId} (${pages.length} pages, ${assets.length} assets)`,
);
