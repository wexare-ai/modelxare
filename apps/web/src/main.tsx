import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { AppProvider } from './lib/app.tsx';
import './styles.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      // A new version waits to be asked (sw-template.js). This app has no update
      // prompt, so it takes each one as soon as it is saved, for the next load.
      const take = (w: ServiceWorker | null) => {
        if (w?.state === 'installed') w.postMessage('skip-waiting');
        else w?.addEventListener('statechange', () => w.state === 'installed' && w.postMessage('skip-waiting'));
      };
      take(reg.waiting);
      take(reg.installing);
      reg.addEventListener('updatefound', () => take(reg.installing));
    })
    .catch((e) => console.warn('service worker registration failed', e));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);
