import { useEffect, useRef } from 'react';
import { Heading } from '../../components/Heading.jsx';
import { ErrorNote } from '../../components/Note.jsx';
import { Pager } from '../../components/Pager.jsx';
import { transfer } from '../../lib/transfer.js';
import { usePagination } from '../../lib/usePagination.js';
import { usePoll } from '../../lib/usePoll.js';
import './camdx.css';
import { Crossing } from './Crossing.jsx';

const PAGE_SIZE = 10;

// The CamDX exchange log, live: every registry call drawn as a line from the caller, through
// the gateway, to GDI. A refused call stops at the gateway. Newest first; the transfer service
// returns the latest 40.
export function CrossingsLedger({ focusId }) {
  const { data: rows, error } = usePoll(() => transfer.exchangeLog(), [], 1500);
  const pages = usePagination(rows, PAGE_SIZE);

  // Rows newer than the last poll draw their line in (see .crossing.is-new in camdx.css).
  const shownUpTo = useRef(null);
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
        {pages.items.map((row) => (
          <Crossing
            key={row.id}
            row={row}
            isNew={previous !== null && row.id > previous}
            focused={Boolean(focusId) && row.requestId === focusId}
          />
        ))}
      </ol>
      <Pager {...pages} label="CamDX log pages" />
    </div>
  );
}
