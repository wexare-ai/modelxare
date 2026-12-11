import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { loadClientConfig } from '../web/client-config.ts';

// The simple app runs the same engine as apps/web (catalog worker, verified
// downloads, wllama), so it needs the same endpoints, isolation headers and
// dependency handling.

const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/** Files for search engines and link previews only: the app never loads them, so they aren't saved for offline use. */
const NOT_OFFLINE = new Set(['sw.js', 'og-image.png', 'robots.txt', 'sitemap.xml']);

/**
 * Same offline shell as apps/web: sw.js precaches every built asset, so the app
 * (with both runtimes, models aside) opens and runs without a network once loaded.
 */
function offlineShell(): Plugin {
  return {
    name: 'wexare-offline-shell',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const publicFiles = readdirSync(join(import.meta.dirname, 'public'));
      const assets = [...Object.keys(bundle), ...publicFiles].filter((f) => !f.endsWith('.map') && !NOT_OFFLINE.has(f));
      const version = createHash('sha256').update(assets.sort().join('\n')).digest('hex').slice(0, 16);
      const template = readFileSync(join(import.meta.dirname, '../web/src/sw-template.js'), 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace('__VERSION__', version).replace('__ASSETS__', JSON.stringify(['./', ...assets.map((a) => `./${a}`)])),
      });
    },
  };
}

/**
 * How many people starred the code on GitHub (__SOURCE_STARS__), read once when
 * the app is built (every deploy), so visitors' browsers never ask GitHub and it
 * shows offline. WEXARE_SOURCE_STARS sets it instead (tests), "" for none. Not
 * when developing, another host, no network or GitHub's rate limit: null, and
 * no count is shown.
 */
function sourceStars(): Plugin {
  return {
    name: 'wexare-source-stars',
    async config(_config, { command }) {
      const repo = loadClientConfig().sourceCode?.match(/^https:\/\/(?:www\.)?github\.com\/([^/]+\/[^/]+)$/)?.[1];
      const given = process.env.WEXARE_SOURCE_STARS;
      let stars: unknown = null;
      if (given !== undefined) {
        stars = given.trim() === '' ? null : Number(given);
        if (stars !== null && !(Number.isSafeInteger(stars) && (stars as number) >= 0)) throw new Error(`WEXARE_SOURCE_STARS: ${JSON.stringify(given)} isn't a number of stars`);
      } else if (command === 'build' && repo) {
        try {
          const res = await fetch(`https://api.github.com/repos/${repo}`, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(5000) });
          if (res.ok) stars = ((await res.json()) as { stargazers_count?: unknown }).stargazers_count;
        } catch {
          // offline or slow: no count
        }
      }
      const count = typeof stars === 'number' && Number.isSafeInteger(stars) && stars >= 0 ? stars : null;
      return { define: { __SOURCE_STARS__: JSON.stringify(count) } };
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineShell(), sourceStars()],
  define: { __CLIENT_CONFIG__: JSON.stringify(loadClientConfig()) },
  server: { port: 5174, strictPort: true, headers: isolation },
  preview: { port: 4174, strictPort: true, headers: isolation },
  // Pre-bundling these breaks the paths they use to load their .wasm files.
  // @wexare/laya-web is still pre-bundled and imports onnxruntime-web by name,
  // so onnxruntime-web is a direct dependency: with pnpm, only packages that
  // declare it can resolve it.
  // The workers' imports aren't found by Vite's start-up scan, so list them:
  // otherwise Vite reloads the page the first time each worker starts.
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm', '@wllama/wllama', 'onnxruntime-web'],
    include: ['@wexare/laya-web/worker', '@wexare/web > @wexare/catalog > fflate'],
  },
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 4096 },
});
