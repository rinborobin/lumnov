import { useEffect, useState } from 'react';
import { api, usePoll } from './api.js';
import { Citizen } from './Citizen.jsx';
import { Ledger } from './Ledger.jsx';
import { Officer } from './Officer.jsx';

const VIEWS = [
  ['stage', 'Stage'],
  ['citizen', 'Citizen'],
  ['officer', 'Office'],
  ['camdx', 'CamDX'],
];

function useHashView() {
  const read = () => {
    const v = window.location.hash.replace('#/', '');
    return VIEWS.some(([key]) => key === v) ? v : 'stage';
  };
  const [view, setView] = useState(read);
  useEffect(() => {
    const onChange = () => setView(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return [view, (v) => (window.location.hash = `#/${v}`)];
}

export default function App() {
  const [view, setView] = useHashView();
  const identities = usePoll(() => api('/demo/identities'), []);
  const [resetKey, setResetKey] = useState(0);
  const [focusId, setFocusId] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  async function reset() {
    if (!window.confirm('Reset the demo? This reloads the placeholder registry, empties the CamDX log and deletes every move.')) return;
    setBusy(true);
    try {
      await api('/demo/reset', { method: 'POST' });
      setResetKey((k) => k + 1);
      setFocusId(null);
      setNotice('Demo reset: placeholder registry, empty CamDX log, no moves.');
    } catch (err) {
      setNotice(err.message);
    }
    setBusy(false);
  }

  async function probe(kind) {
    try {
      const r = await api('/demo/probe', { method: 'POST', body: { kind, applicationId: focusId ?? undefined } });
      setNotice(`CamDX refused ${r.call} with ${r.result.error}: ${r.result.message}`);
    } catch (err) {
      setNotice(err.message);
    }
  }

  if (identities.error) {
    return (
      <main className="fatal">
        <h1>Lumnov cannot reach its services</h1>
        <p>{identities.error.message}</p>
      </main>
    );
  }
  if (!identities.data) return <p className="fatal">Loading…</p>;

  return (
    <div className="app">
      <a className="skip-link" href="#stage">
        Skip to content
      </a>
      <header className="topbar">
        <p className="brand">
          <span className="brand__name">Lumnov</span>
          <span className="brand__kh" lang="km">
            ផ្លាស់ប្តូរទីលំនៅ
          </span>
        </p>
        <nav className="views" aria-label="View">
          {VIEWS.map(([key, label]) => (
            <a key={key} href={`#/${key}`} className={`views__item ${view === key ? 'is-active' : ''}`} aria-current={view === key ? 'page' : undefined} onClick={() => setView(key)}>
              {label}
            </a>
          ))}
        </nav>
        <div className="demo-controls" role="group" aria-label="Demo controls">
          <span className="demo-controls__label">Show a refused call:</span>
          <button type="button" className="button button--on-dark" onClick={() => probe('unknown-client')}>
            Unknown system
          </button>
          <button type="button" className="button button--on-dark" onClick={() => probe('closed-consent')}>
            After consent closed
          </button>
          <button type="button" className="button button--on-dark button--outline" disabled={busy} onClick={reset}>
            Reset demo
          </button>
        </div>
      </header>

      <main className="stage" id="stage" data-view={view}>
        <section className="pane pane--citizen" aria-label="Citizen’s phone">
          <p className="pane__caption">Citizen’s phone</p>
          <Citizen key={`c${resetKey}`} citizens={identities.data.citizens} onFocus={setFocusId} />
        </section>
        <section className="pane pane--officer" aria-label="Commune office">
          <p className="pane__caption">Commune office</p>
          <Officer key={`o${resetKey}`} officers={identities.data.officers} onFocus={setFocusId} />
        </section>
        <section className="pane pane--ledger" aria-label="CamDX gateway">
          <p className="pane__caption">CamDX gateway</p>
          <Ledger key={`l${resetKey}`} focusId={focusId} />
        </section>
      </main>

      <div className="toast" role="status" aria-live="polite">
        {notice && <p className="toast__body">{notice}</p>}
      </div>
    </div>
  );
}
