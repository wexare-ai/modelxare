import { useEffect, useState } from 'react';
import { Analytics, type BeforeSend } from '@vercel/analytics/react';
import { remoteHelp } from '@wexare/router';
import { BrandDefs } from './Brand.tsx';
import { useConnection, useStorage } from './engine.ts';
import { Home } from './Home.tsx';
import { Landing } from './Landing.tsx';
import { ModelPage } from './ModelPage.tsx';
import { Settings } from './Settings.tsx';
import { MAKER_SITE, SOURCE_CODE, SOURCE_HOST, SOURCE_STARS, SourceMark, starCount } from './SourceCode.tsx';
import type { TaskId } from './models.ts';
import { useOnlineHelp } from './routing.ts';
import { usePwa } from './pwa.ts';
import { WexareLogo } from './WexareLogo.tsx';
import { Train } from './Train.tsx';
import { Xare } from './Xare.tsx';

const modelInHash = () => /^#\/model\/([0-9a-f]{64})$/.exec(location.hash)?.[1] ?? null;
const settingsInHash = () => location.hash === '#/settings';
const xareInHash = () => location.hash === '#/xare';
const trainInHash = () => location.hash === '#/xare/train';
/** The working app: the Ask box and every model. The front page (#/) says what modelXare is for. */
const tryInHash = () => location.hash === '#/try';
const landingInHash = () => !modelInHash() && !settingsInHash() && !xareInHash() && !trainInHash() && !tryInHash();

/**
 * The page for Vercel Analytics. The app routes by hash, which the analytics
 * script doesn't see, so each screen is reported as a path of its own. Only
 * these fixed paths and a model's release ID are sent, never what people type.
 */
const pageInHash = (): { route: string; path: string } => {
  const id = modelInHash();
  if (id) return { route: '/model/[id]', path: `/model/${id}` };
  const path = settingsInHash() ? '/settings' : xareInHash() ? '/xare' : trainInHash() ? '/xare/train' : tryInHash() ? '/try' : '/';
  return { route: path, path };
};

/** Report the URL without its hash: the path above already says which screen it is. */
const withoutHash: BeforeSend = (event) => ({ ...event, url: event.url.split('#')[0]! });

const CONNECTION: Record<ReturnType<typeof useConnection>, string> = {
  connecting: 'Connecting',
  online: 'Up to date',
  offline: 'Offline, showing saved models',
};

export function App() {
  const { init, steppedAside } = useStorage();
  const connection = useConnection();
  const [modelId, setModelId] = useState(modelInHash);
  const [settings, setSettings] = useState(settingsInHash);
  const [xare, setXare] = useState(xareInHash);
  const [train, setTrain] = useState(trainInHash);
  const [landing, setLanding] = useState(landingInHash);
  const [page, setPage] = useState(pageInHash);
  const help = remoteHelp(useOnlineHelp());
  const [task, setTask] = useState<TaskId | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onHash = () => {
      setModelId(modelInHash());
      setSettings(settingsInHash());
      setXare(xareInHash());
      setTrain(trainInHash());
      setLanding(landingInHash());
      setPage(pageInHash());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  if (steppedAside && !landing) {
    return (
      <div className="app">
        <BrandDefs />
        <main className="aside">
          <WexareLogo className="aside-mark" />
          <h1>modelXare is open in another tab</h1>
          <p>It works in one tab at a time.</p>
          <button className="primary" onClick={() => location.reload()}>
            Use it here
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <Analytics route={page.route} path={page.path} beforeSend={withoutHash} />
      <BrandDefs />
      <header className="nav">
        {/* modelXare (and its mark) go to the front page; weXare, its maker, to weXare's site. */}
        <div className="brand">
          <a className="brand-home" href="#/" tabIndex={-1} aria-hidden="true">
            <WexareLogo className="brand-mark" />
          </a>
          <span className="brand-name">
            <a className="brand-word" href="#/">
              modelXare
            </a>
            <span className="brand-by">
              by{' '}
              {MAKER_SITE ? (
                <a href={MAKER_SITE} target="_blank" rel="noopener noreferrer">
                  <b>weXare</b>
                </a>
              ) : (
                <b>weXare</b>
              )}
            </span>
          </span>
        </div>
        {landing ? (
          <span className="nav-right">
            <a className="nav-link nav-hide-small" href="#/xare">
              Xare your model
            </a>
            <OpenSource />
            <a className="pill-yellow nav-try" href="#/try">
              Try it
            </a>
          </span>
        ) : (
          <span className="nav-right">
            <span className={`connection ${connection}`}>
              <span className="connection-text">{CONNECTION[connection]}</span>
            </span>
            <OpenSource />
            <Install />
            <a className="nav-link" href="#/settings">
              Settings
            </a>
          </span>
        )}
      </header>

      {landing ? (
        <Landing />
      ) : (
        <main className="page">
          {init && !init.persistent && (
            <div className="note" role="status">
              <p>modelXare can’t save anything in this tab right now. Close other modelXare tabs, then reload.</p>
              <button className="secondary" onClick={() => location.reload()}>
                Reload
              </button>
            </div>
          )}

          {settings ? (
            <Settings back={() => (location.hash = '#/try')} />
          ) : xare ? (
            <Xare back={() => (location.hash = '#/try')} />
          ) : train ? (
            <Train back={() => (location.hash = '#/xare')} />
          ) : modelId ? (
            <ModelPage id={modelId} preferredTask={task} back={() => (location.hash = '#/try')} />
          ) : (
            <Home task={task} setTask={setTask} query={query} setQuery={setQuery} open={(id) => (location.hash = `#/model/${id}`)} />
          )}
        </main>
      )}

      <UpdateReady />

      <footer className="foot">
        <WexareLogo className="foot-mark" />
        <span>
          {help
            ? `Models run in this browser. With online help on, only steps no model here can do are sent to ${help.provider}.`
            : 'Models run in this browser. What you type is never sent anywhere.'}
        </span>
      </footer>
    </div>
  );
}

/** When the browser offers installation: modelXare in its own window, working offline. The words only on wider screens. */
function Install() {
  const pwa = usePwa();
  if (!pwa.prompt || pwa.installed) return null;
  return (
    <button className="nav-link nav-install" onClick={() => void pwa.install()} title="Install modelXare: it opens in its own window and works offline" data-testid="install">
      <svg className="nav-install-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12M7 10l5 5 5-5M4 19h16" />
      </svg>
      <span className="nav-code-text">Install</span>
    </button>
  );
}

/** A new version is saved on this device: it starts when people reload, never in the middle of something. */
function UpdateReady() {
  const pwa = usePwa();
  if (!pwa.updateReady) return null;
  return (
    <div className="update" role="status" data-testid="update-ready">
      <span>A new version of modelXare is ready.</span>
      <button className="update-go" onClick={() => pwa.update()}>
        Reload
      </button>
    </div>
  );
}

/**
 * modelXare is open source, said on every page: its mark and the words (the mark
 * alone on phones), and how many people starred it on GitHub when that's known.
 */
function OpenSource() {
  if (!SOURCE_CODE) return null;
  const stars = SOURCE_STARS === null ? '' : `${SOURCE_STARS.toLocaleString('en')} ${SOURCE_STARS === 1 ? 'star' : 'stars'}`;
  return (
    <a
      className="nav-link nav-code"
      href={SOURCE_CODE}
      target="_blank"
      rel="noopener noreferrer"
      title={`modelXare’s code on ${SOURCE_HOST}${stars && `, ${stars}`}`}
      aria-label={stars ? `Open source, ${stars}` : undefined}
    >
      <SourceMark className="nav-code-mark" />
      <span className="nav-code-text">Open source</span>
      {SOURCE_STARS !== null && (
        <span className="nav-code-stars" data-testid="source-stars">
          {/* GitHub's Octicons star-fill (MIT, see NOTICE) */}
          <svg className="nav-code-star" viewBox="0 0 16 16" aria-hidden="true">
            <path
              fill="currentColor"
              d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"
            />
          </svg>
          {starCount(SOURCE_STARS)}
        </span>
      )}
    </a>
  );
}
