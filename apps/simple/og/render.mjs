// Renders the link-preview images into public/. Run from the repo root:
//   node apps/simple/og/render.mjs
// - og-image.png (1200×630 drawn at 2×, so 2400×1260: sharp on retina feeds) from og/card.html, for LinkedIn, X, Slack, iMessage…
// - icon-512.png and apple-touch-icon.png (180) from public/favicon.svg, for the
//   structured-data logo and home-screen icons (PNG, since not every reader takes SVG).
// Uses the Playwright that tests/ already installs.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const out = (f) => join(here, '../public', f);
const { chromium } = createRequire(join(here, '../../../tests/package.json'))('@playwright/test');

const browser = await chromium.launch();
const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
await card.goto(pathToFileURL(join(here, 'card.html')).href);
await card.evaluate(() => document.fonts.ready);
await card.screenshot({ path: out('og-image.png') });
const page = await browser.newPage();

const svg = readFileSync(out('favicon.svg'), 'utf8');
// iOS rounds the apple-touch-icon itself and fills transparency with black, so that one is opaque navy.
for (const [file, size, bg] of [['icon-512.png', 512, 'transparent'], ['apple-touch-icon.png', 180, '#10183C']]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}body{background:${bg}}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: out(file), omitBackground: bg === 'transparent' });
}
await browser.close();
