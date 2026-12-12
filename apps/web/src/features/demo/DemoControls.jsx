import { useState } from 'react';
import { transfer } from '../../lib/transfer.js';

// Demo only: show CamDX refusing calls, and reset everything between runs.
// Not part of the product; remove this group (and /demo/* on the server) for a real deployment.
export function DemoControls({ focusId, onReset, onNotice }) {
  const [busy, setBusy] = useState(false);

  async function probe(kind) {
    try {
      const r = await transfer.probe(kind, focusId ?? undefined);
      onNotice(`CamDX refused ${r.call} with ${r.result.error}: ${r.result.message}`);
    } catch (err) {
      onNotice(err.message);
    }
  }

  async function reset() {
    if (!window.confirm('Reset the demo? This reloads the registry data, empties the CamDX log and deletes every move.')) return;
    setBusy(true);
    try {
      await transfer.resetDemo();
      onReset();
      onNotice('Demo reset: registry reloaded, empty CamDX log, no moves.');
    } catch (err) {
      onNotice(err.message);
    }
    setBusy(false);
  }

  return (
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
  );
}
