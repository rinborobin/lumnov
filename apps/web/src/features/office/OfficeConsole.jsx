import { useEffect, useState } from 'react';
import { transfer } from '../../lib/transfer.js';
import { usePoll } from '../../lib/usePoll.js';
import { BookTasks } from './BookTasks.jsx';
import { Inbox } from './Inbox.jsx';
import { MoveFile } from './MoveFile.jsx';
import './office.css';

// A commune office. Pick the officer (and so the commune) at the top; two tabs: moves into this
// commune to decide on, and residence books to print, update or cancel.
export function OfficeConsole({ officers, onFocus }) {
  const [officerId, setOfficerId] = useState(officers[0].id);
  const officer = officers.find((o) => o.id === officerId);
  const inbox = usePoll(() => transfer.incoming(officer.commune), [officer.commune], 2000);
  const books = usePoll(() => transfer.bookTasks(officer.commune), [officer.commune], 2000);
  const [selectedId, setSelectedId] = useState(null);
  const [tab, setTab] = useState('moves');
  const openBooks = books.data?.filter((b) => b.status !== 'DONE').length ?? 0;

  // Open the newest waiting move when nothing is selected.
  useEffect(() => {
    if (selectedId || !inbox.data?.length) return;
    setSelectedId((inbox.data.find((a) => a.status === 'SUBMITTED') ?? inbox.data[0]).id);
  }, [inbox.data, selectedId]);

  useEffect(() => {
    if (selectedId) onFocus(selectedId); // highlight its rows in the CamDX pane
  }, [selectedId, onFocus]);

  return (
    <div className="desk">
      <header className="desk__header">
        <div>
          <p className="desk__office" lang="km">
            {officer.communeKh}
          </p>
          <p className="desk__office-en">{officer.communeEn} commune office</p>
        </div>
        <label className="desk__who">
          <span className="visually-hidden">Signed in as</span>
          <select
            className="input input--on-dark"
            value={officerId}
            onChange={(e) => {
              setOfficerId(e.target.value);
              setSelectedId(null);
            }}
          >
            {officers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}, {o.communeEn}
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className="desk__tabs" role="tablist" aria-label="Work">
        <button type="button" role="tab" aria-selected={tab === 'moves'} className="desk__tab" onClick={() => setTab('moves')}>
          Incoming moves
        </button>
        <button type="button" role="tab" aria-selected={tab === 'books'} className="desk__tab" onClick={() => setTab('books')}>
          Residence books
          {openBooks > 0 && (
            <span className="count" aria-label={`${openBooks} to do`}>
              {openBooks}
            </span>
          )}
        </button>
      </div>

      {/* key: a different commune starts again at page 1 */}
      {tab === 'books' && (
        <BookTasks key={officer.id} tasks={books.data} error={books.error} officer={officer} refresh={books.refresh} />
      )}

      <div className="desk__body" hidden={tab !== 'moves'}>
        <Inbox
          key={officer.id}
          applications={inbox.data}
          error={inbox.error}
          communeEn={officer.communeEn}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        {selectedId && <MoveFile key={selectedId} id={selectedId} officer={officer} />}
      </div>
    </div>
  );
}
