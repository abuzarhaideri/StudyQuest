/**
 * Renders the PNG app icons from public/icons/icon.svg with headless Chromium.
 * Run after changing the SVG: node apps/web/scripts/generate-icons.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const iconsDir = fileURLToPath(new URL('../public/icons/', import.meta.url));
const source = readFileSync(`${iconsDir}icon.svg`, 'utf8');

// Platforms cut maskable and Apple icons to their own shape, so those get a
// full-bleed background; maskable content must also stay inside the middle 80%.
const fullBleed = source.replace(' rx="112"', '');
const maskable = fullBleed.replace(
  '<g id="mark">',
  '<g id="mark" transform="translate(256 256) scale(0.8) translate(-256 -256)">',
);
if (fullBleed === source || maskable === fullBleed) {
  throw new Error('icon.svg no longer has the expected background and "mark" group.');
}

const targets = [
  { file: 'icon-192.png', size: 192, svg: source },
  { file: 'icon-512.png', size: 512, svg: source },
  { file: 'icon-maskable-512.png', size: 512, svg: maskable },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed },
];

const browser = await chromium.launch();
try {
  for (const { file, size, svg } of targets) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );
    await page.screenshot({ path: `${iconsDir}${file}`, omitBackground: true });
    await page.close();
    console.log(`${file} (${size}x${size})`);
  }
} finally {
  await browser.close();
}
