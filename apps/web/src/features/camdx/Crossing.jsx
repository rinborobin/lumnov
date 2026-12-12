import { Icon } from '../../components/Icon.jsx';
import { time } from '../../lib/format.js';
import { CLIENT_LABEL, CONSENT_LABEL } from '../../lib/labels.js';

// One exchange_log row. row: { id, timestamp, client, provider, method, path, requestId,
// result: 'ALLOWED' | 'DENIED', errorCode, consent, durationMs }.
export function Crossing({ row, isNew, focused }) {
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

  const from = CLIENT_LABEL[row.client] ?? 'Unknown system';
  let outcome = `Refused (${row.errorCode})`;
  if (allowed) outcome = row.errorCode === 0 ? 'Answered' : `GDI answered ${row.errorCode}`;
  const tone = !allowed ? 'stamp' : row.errorCode === 0 ? 'seal' : 'amber';

  return (
    <li className={`crossing crossing--${allowed ? 'allowed' : 'denied'} ${isNew ? 'is-new' : ''} ${focused ? 'is-focused' : ''}`}>
      <p className="crossing__call">
        <span className="crossing__method">{row.method}</span> <span className="mono">{row.path}</span>
      </p>
      <div
        className="wire"
        role="img"
        aria-label={allowed ? `${from} to GDI through CamDX: ${outcome}` : `${from} stopped at CamDX: ${outcome}`}
      >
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
        <span>{CONSENT_LABEL[row.consent] ?? 'consent not reached'}</span>
        <span>{row.durationMs} ms</span>
        <span>{time(row.timestamp)}</span>
        {row.requestId && <span className="mono">{row.requestId}</span>}
      </p>
    </li>
  );
}
