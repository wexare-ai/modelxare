// modelXare (apps/simple) as an installable app that works offline: the browser
// finds a valid manifest, the service worker saves the whole app, and with the
// network off the app reloads and runs a saved real model.
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { SIMPLE, evidence, runDir } from '../support/env.ts';

test('PWA: installable, saved on the device, and a saved model runs offline', async () => {
  const profile = mkdtempSync(join(runDir(), 'profile-pwa-'));
  const context = await chromium.launchPersistentContext(profile, { headless: true, serviceWorkers: 'allow' });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${SIMPLE}/#/try`);

  // Installable: Chromium's own check of the manifest, icons and service worker.
  const cdp = await context.newCDPSession(page);
  const manifest = (await cdp.send('Page.getAppManifest')) as { url: string; errors: { message: string }[]; data?: string };
  expect(manifest.url).toBe(`${SIMPLE}/manifest.webmanifest`);
  expect(manifest.errors).toEqual([]);
  const data = JSON.parse(manifest.data ?? '{}');
  expect(data).toMatchObject({ name: 'modelXare by weXare', short_name: 'modelXare', display: 'standalone', start_url: './#/try' });
  expect(data.icons.some((i: { purpose: string; sizes: string }) => i.purpose === 'maskable' && i.sizes === '512x512')).toBe(true);
  for (const icon of data.icons as { src: string; type: string }[]) {
    const res = await page.request.get(new URL(icon.src, `${SIMPLE}/`).href);
    expect(res.ok(), icon.src).toBe(true);
    expect(res.headers()['content-type']).toContain(icon.type);
  }
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 120_000 });
  await expect.poll(async () => ((await cdp.send('Page.getInstallabilityErrors')) as { installabilityErrors: unknown[] }).installabilityErrors, { timeout: 30_000 }).toEqual([]);

  // Everything the app loads is saved, but not the files only search engines and link previews read.
  const saved = await page.evaluate(async () => {
    const keys = await caches.keys();
    const cache = await caches.open(keys.find((k) => k.startsWith('wexare-shell-'))!);
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(saved).toEqual(expect.arrayContaining(['/', '/manifest.webmanifest', '/icon-192.png', '/icon-maskable-512.png']));
  expect(saved.some((p) => /\/assets\/wllama-.*\.wasm$/.test(p))).toBe(true);
  expect(saved.some((p) => /\/assets\/ort-wasm.*\.wasm$/.test(p))).toBe(true);
  expect(saved).not.toContain('/og-image.png');
  expect(saved.filter((p) => p.endsWith('.map'))).toEqual([]);

  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByTestId('offline-status')).toContainText('saved on this device, so it opens without internet');

  // Use a real model once, online, so it is saved.
  await page.getByRole('button', { name: 'Back' }).click();
  await page.locator('.model', { hasText: 'Bedtime story base' }).click();
  await page.getByRole('button', { name: 'Try an example' }).click();
  await page.getByTestId('run').click();
  await expect(page.getByTestId('answer')).toBeVisible({ timeout: 300_000 });
  await page.getByRole('button', { name: 'All models' }).click();
  await expect(page.locator('.model', { hasText: 'Bedtime story base' }).locator('.model-status')).toHaveText('Ready');

  // No network at all: the app opens from the device and the saved model still runs.
  await context.setOffline(true);
  const requests: string[] = [];
  const failed: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('requestfailed', (r) => failed.push(`${r.url()} ${r.failure()?.errorText}`));
  const t0 = Date.now();
  await page.reload();
  await expect(page.locator('.model', { hasText: 'Bedtime story base' }).locator('.model-status')).toHaveText('Ready', { timeout: 30_000 });
  const reloadMs = Date.now() - t0;
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true); // threads for the runtimes still work
  await expect(page.locator('.connection')).toHaveText('Offline, showing saved models', { timeout: 60_000 });

  await page.locator('.model', { hasText: 'Bedtime story base' }).click();
  await page.getByRole('button', { name: 'Try an example' }).click();
  const prompt = await page.getByTestId('input').inputValue();
  await page.getByTestId('run').click();
  const answer = page.getByTestId('answer');
  await expect(answer).toBeVisible({ timeout: 300_000 });
  const text = await answer.locator('p').innerText();
  expect(text.startsWith(prompt)).toBe(true);
  expect(text.length).toBeGreaterThan(prompt.length + 10);
  await context.setOffline(false);

  // Offline, the app asked only itself (relays are WebSockets, which never show here). Analytics may fail; nothing else did.
  const http = requests.filter((u) => /^https?:/.test(u));
  expect(http.filter((u) => !u.startsWith(SIMPLE))).toEqual([]);
  expect(failed.filter((f) => !f.includes('/_vercel/'))).toEqual([]);
  evidence('PWA', { manifest_errors: manifest.errors, saved_files: saved.length, offline_reload_ms: reloadMs, offline_answer: text, offline_http_requests: http.length });
  await context.close();
  rmSync(profile, { recursive: true, force: true });
});
