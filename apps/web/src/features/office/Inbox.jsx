import { ErrorNote } from '../../components/Note.jsx';
import { Pager } from '../../components/Pager.jsx';
import { StatusPill } from '../../components/StatusPill.jsx';
import { nameEn } from '../../lib/format.js';
import { usePagination } from '../../lib/usePagination.js';

const PAGE_SIZE = 6;

// Moves into this commune, newest first, a page at a time.
export function Inbox({ applications, error, communeEn, selectedId, onSelect }) {
  const pages = usePagination(applications, PAGE_SIZE);
  return (
    <nav className="inbox" aria-label="Incoming moves">
      <ErrorNote error={error} />
      {applications?.length === 0 && (
        <p className="hint">No moves into {communeEn} yet. Submit one from the citizen’s phone.</p>
      )}
      <ul className="inbox__list">
        {pages.items.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className={`inbox__item ${a.id === selectedId ? 'is-selected' : ''}`}
              aria-current={a.id === selectedId ? 'true' : undefined}
              onClick={() => onSelect(a.id)}
            >
              <span className="inbox__name">{nameEn(a.citizen)}</span>
              <span className="inbox__meta">
                <span className="mono">{a.id}</span> from {a.origin?.address?.commune.nameEn ?? a.origin?.villageCode}
              </span>
              <StatusPill status={a.status} />
            </button>
          </li>
        ))}
      </ul>
      <Pager {...pages} label="Incoming moves pages" />
    </nav>
  );
}
