import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// weXare's typefaces, bundled so the app keeps its look offline.
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import '@fontsource-variable/outfit/wght.css';
import '@fontsource/kalam/latin-400.css';
import '@fontsource/kalam/latin-700.css';
import '@fontsource/caveat-brush/latin-400.css';
import { App } from './App.tsx';
import { pwa } from './pwa.ts';
import './styles.css';

// Before the first render: the browser may offer installation right away.
pwa.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
