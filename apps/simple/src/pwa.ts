// modelXare as an app people install and use without internet. The service
// worker (sw.js, built by vite.config.ts from apps/web/src/sw-template.js) keeps
// the whole app on the device; saved models live in the browser's own storage.
// This module registers it, offers the browser's install prompt, says when a
// new version is ready, and asks the browser to keep saved models.
import { useSyncExternalStore } from 'react';

/** Chromium's install prompt (not in the DOM typings). */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** iPhone and iPad (iPadOS says it is a Mac): installed from the Share menu, never from a prompt. */
export const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

class Pwa extends EventTarget {
  /** Running as the installed app, in its own window. */
  installed = standalone();
  /** The browser offers to install modelXare now (Chromium: Chrome, Edge, Android). */
  prompt: InstallPrompt | null = null;
  /** The whole app is saved on this device, so it opens without internet. */
  offlineReady = false;
  /** A new version is saved and starts at the next reload. */
  updateReady = false;
  private waiting: ServiceWorker | null = null;
  private reloading = false;

  private changed() {
    this.dispatchEvent(new Event('change'));
  }

  start() {
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); // our own Install button asks instead of the browser's banner
      this.prompt = e as InstallPrompt;
      this.changed();
    });
    addEventListener('appinstalled', () => {
      this.prompt = null;
      this.installed = true;
      this.changed();
      void keepSaved();
    });
    matchMedia('(display-mode: standalone)').addEventListener('change', () => {
      this.installed = standalone();
      this.changed();
    });

    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
    const sw = navigator.serviceWorker;
    void sw.ready.then(() => {
      this.offlineReady = true;
      this.changed();
    });
    // The new version takes over only when asked to (see update()), so a page never
    // runs half old, half new.
    sw.addEventListener('controllerchange', () => {
      if (this.reloading) location.reload();
    });
    sw.register('./sw.js')
      .then((reg) => {
        const seen = new WeakSet<ServiceWorker>();
        const watch = (w: ServiceWorker | null) => {
          if (!w) return;
          const check = () => {
            // Installed while an older version controls this page: an update, not the first visit.
            if (w.state !== 'installed' || !sw.controller || seen.has(w)) return;
            seen.add(w);
            void runsOn(w, reg.scope).then((current) => {
              // Pages usually load from the network, so this page may already be the new
              // version: then it takes over without a word. Otherwise, people choose when.
              if (current) return w.postMessage('skip-waiting');
              this.waiting = w;
              this.updateReady = true;
              this.changed();
            });
          };
          check();
          w.addEventListener('statechange', check);
        };
        watch(reg.waiting);
        watch(reg.installing);
        reg.addEventListener('updatefound', () => watch(reg.installing));
        // An installed app can stay open for days without loading a page, so look for updates now and then.
        const look = () => void reg.update().catch(() => undefined);
        setInterval(look, 60 * 60 * 1000);
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && look());
      })
      .catch((e) => console.warn('service worker registration failed', e));
  }

  /** Show the browser's install dialog. Resolves true when people said yes. */
  async install(): Promise<boolean> {
    const p = this.prompt;
    if (!p) return false;
    await p.prompt();
    const { outcome } = await p.userChoice;
    this.prompt = null; // a prompt can be used once
    this.changed();
    return outcome === 'accepted';
  }

  /** Switch to the new version: the page reloads on it. */
  update() {
    if (!this.waiting) return location.reload();
    this.reloading = true;
    this.waiting.postMessage('skip-waiting');
  }
}

/** Whether this page's own code is part of the version `w` saved: asked by this module's file name, which changes with every build. */
function runsOn(w: ServiceWorker, scope: string): Promise<boolean> {
  const own = new URL(import.meta.url).href;
  if (!own.startsWith(scope)) return Promise.resolve(false);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 3000);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(e.data === true);
    };
    w.postMessage({ has: `./${own.slice(scope.length)}` }, [channel.port2]);
  });
}

export const pwa = new Pwa();

let version = 0;
pwa.addEventListener('change', () => version++);

/** Re-render when the app's install or update state changes. */
export function usePwa(): Pwa {
  useSyncExternalStore(
    (notify) => {
      pwa.addEventListener('change', notify);
      return () => pwa.removeEventListener('change', notify);
    },
    () => version,
  );
  return pwa;
}

let asked = false;

/**
 * Ask the browser to keep saved models when the device runs low on space, so a
 * model saved for offline use is still there offline. Asked once a model is
 * saved or the app installed, not on first visit (Firefox shows a question).
 */
export async function keepSaved(): Promise<void> {
  if (asked || !navigator.storage?.persist) return;
  asked = true;
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not offered here: saved models stay until the browser needs the space.
  }
}
