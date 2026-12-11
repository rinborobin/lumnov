import { useEffect, useRef } from 'react';
import { api, usePoll } from './api.js';
import { ErrorNote, Heading, Icon, time } from './ui.jsx';

const CLIENTS = {
  'CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER': 'Lumnov',
  'CAMBODIA/GOV/MOP/IDPOOR': 'IDPoor',
};
const CONSENT = { ok: 'consent checked', skipped: 'consent check off', missing: 'no active consent' };

// Every registry call drawn as a line from the caller, through the CamDX gateway, to GDI.
// A refused call stops at the gateway.
export function Ledger({ focusId }) {
  const { data: rows, error } = usePoll(() => api('/exchange-log'), [], 1500);
  const shownUpTo = useRef(null); // rows newer than this draw their line in
  const newestId = rows?.[0]?.id ?? 0;
  const previous = shownUpTo.current;
  useEffect(() => {
    if (rows) shownUpTo.current = newestId;
  }, [rows, newestId]);

  return (
    <div className="ledger">
      <header className="ledger__header">
        <Heading kh="ការផ្លាស់ប្តូរទិន្នន័យ">Data crossing CamDX</Heading>
        <p className="hint">Every registry call goes through the gateway and is logged. A refused call stops there.</p>
        <div className="wire wire--legend" aria-hidden="true">
          <span className="wire__end">Caller</span>
          <span className="wire__line" />
          <span className="wire__gate-label">CamDX</span>
          <span className="wire__line" />
          <span className="wire__end wire__end--far">GDI</span>
        </div>
      </header>
      <ErrorNote error={error} />
      {rows?.length === 0 && <p className="hint ledger__empty">No crossings yet. Start a move on the citizen’s phone.</p>}
      <ol className="ledger__rows" aria-live="polite" aria-relevant="additions">
        {rows?.map((row) => (
          <Crossing key={row.id} row={row} isNew={previous !== null && row.id > previous} focused={Boolean(focusId) && row.requestId === focusId} />
        ))}
      </ol>
    </div>
  );
}

function Crossing({ row, isNew, focused }) {
  const allowed = row.result === 'ALLOWED';
  // Place-name lookups carry no personal data: one quiet line, so the personal-data calls stand out.
  if (allowed && row.path.startsWith('/gazetteer')) {
    return (
      <li className={`crossing crossing--reference ${focused ? 'is-focused' : ''}`}>
        <span className="crossing__dot" aria-hidden="true" />
        <span>
          Place names <span className="mono">{row.path.replace('/gazetteer', '') || '(provinces)'}</span>
        </span>
        <span className="crossing__time">{time(row.timestamp)}</span>
      </li>
    );
  }
  const from = CLIENTS[row.client] ?? 'Unknown system';
  let outcome = `Refused (${row.errorCode})`;
  if (allowed) outcome = row.errorCode === 0 ? 'Answered' : `GDI answered ${row.errorCode}`;
  const tone = !allowed ? 'stamp' : row.errorCode === 0 ? 'seal' : 'amber';

  return (
    <li className={`crossing crossing--${allowed ? 'allowed' : 'denied'} ${isNew ? 'is-new' : ''} ${focused ? 'is-focused' : ''}`}>
      <p className="crossing__call">
        <span className="crossing__method">{row.method}</span> <span className="mono">{row.path}</span>
      </p>
      <div className="wire" role="img" aria-label={allowed ? `${from} to GDI through CamDX: ${outcome}` : `${from} stopped at CamDX: ${outcome}`}>
        <span className="wire__end">{from}</span>
        <span className="wire__line wire__line--in" />
        <span className="wire__gate">
          <Icon name={allowed ? 'check' : 'x'} size={14} />
        </span>
        <span className="wire__line wire__line--out" />
        <span className="wire__end wire__end--far">{allowed ? 'GDI' : ''}</span>
      </div>
      <p className="crossing__meta">
        <span className={`crossing__outcome crossing__outcome--${tone}`}>{outcome}</span>
        <span>{CONSENT[row.consent] ?? 'consent not reached'}</span>
        <span>{row.durationMs} ms</span>
        <span>{time(row.timestamp)}</span>
        {row.requestId && <span className="mono">{row.requestId}</span>}
      </p>
    </li>
  );
}
