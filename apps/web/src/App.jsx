import { useCallback, useState } from 'react';
import { Toast } from './components/Toast.jsx';
import { CrossingsLedger } from './features/camdx/CrossingsLedger.jsx';
import { CitizenPhone } from './features/citizen/CitizenPhone.jsx';
import { DemoControls } from './features/demo/DemoControls.jsx';
import { OfficeConsole } from './features/office/OfficeConsole.jsx';
import { Topbar } from './layout/Topbar.jsx';
import { useHashView } from './lib/router.js';
import { transfer } from './lib/transfer.js';
import { usePoll } from './lib/usePoll.js';

// The shell: top bar, then the stage with three panes (citizen, office, CamDX). On wide screens
// the Stage view shows all three side by side; the other views show one pane.
export default function App() {
  const view = useHashView();
  const identities = usePoll(() => transfer.identities(), []);
  const [resetKey, setResetKey] = useState(0); // bump to remount every pane after a demo reset
  const [focusId, setFocusId] = useState(null); // application highlighted in the CamDX pane
  const [notice, setNotice] = useState('');
  const clearNotice = useCallback(() => setNotice(''), []);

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
      <Topbar view={view}>
        <DemoControls
          focusId={focusId}
          onNotice={setNotice}
          onReset={() => {
            setResetKey((k) => k + 1);
            setFocusId(null);
          }}
        />
      </Topbar>

      <main className="stage" id="stage" data-view={view}>
        <section className="pane pane--citizen" aria-label="Citizen’s phone">
          <p className="pane__caption">Citizen’s phone</p>
          <CitizenPhone key={`c${resetKey}`} citizens={identities.data.citizens} onFocus={setFocusId} />
        </section>
        <section className="pane pane--officer" aria-label="Commune office">
          <p className="pane__caption">Commune office</p>
          <OfficeConsole key={`o${resetKey}`} officers={identities.data.officers} onFocus={setFocusId} />
        </section>
        <section className="pane pane--ledger" aria-label="CamDX gateway">
          <p className="pane__caption">CamDX gateway</p>
          <CrossingsLedger key={`l${resetKey}`} focusId={focusId} />
        </section>
      </main>

      <Toast message={notice} onClear={clearNotice} />
    </div>
  );
}
