import { useEffect, useState } from 'react';
import { api, usePoll } from './api.js';
import { Address, ErrorNote, Heading, Icon, nameEn, nameKh, RELATIONSHIP, StatusPill, time, Timing } from './ui.jsx';

const EVENT_LABEL = {
  CONSENT_GIVEN: 'gave consent',
  IDENTITY_VERIFIED: 'confirmed the identity with GDI',
  RESIDENCE_LOADED: 'loaded the current household from GDI',
  SUBMITTED: 'submitted the move',
  NEW_HEAD_CHOSEN: 'named the next household head',
  APPROVED: 'approved',
  MOVED_OUT: 'ended the old registration',
  MOVED_IN: 'registered the new address',
  COMPLETED: 'completed the move',
  CONSENT_CLOSED: 'closed the consent',
  REJECTED: 'rejected',
  CANCELLED: 'withdrew the move',
  FAILED: 'stopped at a failed registry step',
  RETRY: 'ran the registry steps again',
  BOOKS_QUEUED: 'queued the residence books',
  BOOK_PRINTED: 'printed a residence book',
  BOOK_DONE: 'finished a residence book',
};

const BOOK_STATUS = {
  OPEN: { label: 'To do', tone: 'royal' },
  READY: { label: 'Ready to collect', tone: 'amber' },
  DONE: { label: 'Done', tone: 'seal' },
};

// The destination commune's office: incoming moves, the file, the decision.
export function Officer({ officers, onFocus }) {
  const [officerId, setOfficerId] = useState(officers[0].id);
  const officer = officers.find((o) => o.id === officerId);
  const inbox = usePoll(() => api(`/applications?commune=${officer.commune}`), [officer.commune], 2000);
  const books = usePoll(() => api(`/book-tasks?commune=${officer.commune}`), [officer.commune], 2000);
  const [selectedId, setSelectedId] = useState(null);
  const [tab, setTab] = useState('moves');
  const openBooks = books.data?.filter((b) => b.status !== 'DONE').length ?? 0;

  // Open the newest waiting move automatically when nothing is selected.
  useEffect(() => {
    if (selectedId || !inbox.data?.length) return;
    const waiting = inbox.data.find((a) => a.status === 'SUBMITTED') ?? inbox.data[0];
    setSelectedId(waiting.id);
  }, [inbox.data, selectedId]);

  useEffect(() => {
    if (selectedId) onFocus(selectedId);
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
          {openBooks > 0 && <span className="count" aria-label={`${openBooks} to do`}>{openBooks}</span>}
        </button>
      </div>

      {tab === 'books' && <BookTasks tasks={books.data} error={books.error} officer={officer} refresh={books.refresh} />}

      <div className="desk__body" hidden={tab !== 'moves'}>
        <nav className="inbox" aria-label="Incoming moves">
          <ErrorNote error={inbox.error} />
          {inbox.data?.length === 0 && <p className="hint">No moves into {officer.communeEn} yet. Submit one from the citizen’s phone.</p>}
          <ul className="inbox__list">
            {inbox.data?.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className={`inbox__item ${a.id === selectedId ? 'is-selected' : ''}`}
                  aria-current={a.id === selectedId ? 'true' : undefined}
                  onClick={() => setSelectedId(a.id)}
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
        </nav>
        {selectedId && <File key={selectedId} id={selectedId} officer={officer} />}
      </div>
    </div>
  );
}

// The paper side: books this office prints, hands out, updates or cancels after a move.
function BookTasks({ tasks, error, officer, refresh }) {
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);

  async function act(task, action) {
    setBusy(task.id);
    setActionError(null);
    try {
      await api(`/book-tasks/${task.id}/${action}`, { method: 'POST', body: { officerId: officer.id } });
      await refresh();
    } catch (err) {
      setActionError(err);
    }
    setBusy(null);
  }

  return (
    <section className="books" aria-label="Residence books">
      <p className="hint">
        The registry is already updated. These are the paper books catching up; none of them needs the person who moved
        to come back.
      </p>
      <ErrorNote error={error ?? actionError} />
      {tasks?.length === 0 && <p className="hint books__empty">No residence books to handle in {officer.communeEn}.</p>}
      <ul className="books__list">
        {tasks?.map((t) => {
          const { title, sub, next } = describeTask(t);
          return (
            <li key={t.id} className={`book-task ${t.status === 'DONE' ? 'is-done' : ''}`}>
              <div className="book-task__text">
                <p className="book-task__title">{title}</p>
                <p className="hint">
                  Book <span className="mono">{t.residenceBookNo ?? 'none'}</span>, household <span className="mono">{t.householdId}</span>.{' '}
                  {sub}
                </p>
              </div>
              <span className={`pill pill--${BOOK_STATUS[t.status].tone}`}>{BOOK_STATUS[t.status].label}</span>
              {next && (
                <button type="button" className="button button--primary book-task__action" disabled={busy === t.id} onClick={() => act(t, next.action)}>
                  {next.label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function describeTask(t) {
  const who = nameEn(t.citizen);
  const place = t.address ? `${t.address.village.nameEn}, ${t.address.commune.nameEn}` : '';
  const printedNext = t.status === 'OPEN' ? { action: 'printed', label: 'Mark printed' } : t.status === 'READY' ? { action: 'done', label: 'Mark collected' } : null;
  const byHandNext = (label) => (t.status === 'OPEN' ? { action: 'done', label } : null);
  switch (t.kind) {
    case 'ISSUE_NEW':
      return { title: `New book for ${who}`, sub: `${place}. They collect it in one visit.`, next: printedNext };
    case 'REISSUE_NEW_HEAD':
      return {
        title: `Reissue the family book: ${nameEn(t.newHead)} is now head`,
        sub: `${who} moved out. The family collects the new book.`,
        next: printedNext,
      };
    case 'REMOVE_MEMBER':
      return { title: `Remove ${who} from the family book`, sub: 'When the family next brings the book.', next: byHandNext('Mark updated') };
    default:
      return { title: 'Cancel the household book', sub: `${who} was the last member. When the book is handed in.`, next: byHandNext('Mark cancelled') };
  }
}

function File({ id, officer }) {
  const { data: app, error, refresh } = usePoll(() => api(`/applications/${id}`), [id], 2000);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  if (!app) return <div className="file">{<ErrorNote error={error} />}</div>;

  async function act(action, body) {
    setBusy(action);
    setActionError(null);
    try {
      await api(`/applications/${id}/${action}`, { method: 'POST', body: { officerId: officer.id, ...body } });
      setRejecting(false);
      await refresh();
    } catch (err) {
      setActionError(err);
    }
    setBusy(null);
  }

  const newHead = app.origin?.members.find((m) => m.idNumber === app.newHeadIdNumber);
  return (
    <article className="file" aria-labelledby="file-title">
      <header className="file__header">
        <div>
          <p className="file__kh" lang="km">
            {nameKh(app.citizen)}
          </p>
          <h3 className="file__name" id="file-title">
            {nameEn(app.citizen)}
          </h3>
          <p className="file__meta">
            ID <span className="mono">{app.idNumber}</span>, born {app.citizen.dob}, move <span className="mono">{app.id}</span>
          </p>
        </div>
        <StatusPill status={app.status} />
      </header>

      <p className="verified">
        <Icon name="shield" />
        Sign-in details match the GDI registry
      </p>

      <div className="file__move">
        <section className="file__place" aria-label="From">
          <p className="place__label">From</p>
          <Address place={app.origin} />
          <p className="hint">
            {RELATIONSHIP[app.origin.relationshipToHead]} in household {app.origin.householdId}
          </p>
        </section>
        <div className="file__arrow">
          <Icon name="arrow" size={24} />
        </div>
        <section className="file__place" aria-label="To">
          <p className="place__label">To</p>
          <Address place={app.destination} />
          <p className="hint">{app.destination.tenure === 'RENTER' ? 'Rented' : 'Owned'}, new household</p>
        </section>
      </div>

      {newHead && (
        <p className="note">
          <Icon name="user" />
          <span>
            {nameEn(newHead)} becomes head of {app.origin.householdId} in the old commune.
          </span>
        </p>
      )}
      {app.warnings.map((w) => (
        <p key={w.code} className="note note--amber">
          <Icon name="warning" />
          <span>{w.message}. Not a reason to refuse; remind the citizen to renew it.</span>
        </p>
      ))}
      {app.status === 'FAILED' && (
        <p className="note note--amber">
          <Icon name="warning" />
          <span>
            The {app.error.step} step did not finish: {app.error.message}. Running it again is safe: finished steps are not
            repeated.
          </span>
        </p>
      )}

      {app.status === 'SUBMITTED' && !rejecting && (
        <div className="actions actions--left">
          <button type="button" className="button button--primary" disabled={Boolean(busy)} onClick={() => act('approve')}>
            {busy === 'approve' ? 'Updating the registry…' : 'Approve move'}
          </button>
          <button type="button" className="button button--quiet" disabled={Boolean(busy)} onClick={() => setRejecting(true)}>
            Reject…
          </button>
        </div>
      )}
      {rejecting && (
        <div className="reject">
          <label className="field">
            <span className="field__label">Reason the citizen will see</span>
            <textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="actions actions--left">
            <button type="button" className="button button--danger" disabled={!reason.trim() || Boolean(busy)} onClick={() => act('reject', { reason })}>
              Reject move
            </button>
            <button type="button" className="button button--quiet" onClick={() => setRejecting(false)}>
              Keep it
            </button>
          </div>
        </div>
      )}
      {app.status === 'FAILED' && (
        <div className="actions actions--left">
          <button type="button" className="button button--primary" disabled={Boolean(busy)} onClick={() => act('retry')}>
            {busy === 'retry' ? 'Running…' : 'Run registry steps again'}
          </button>
        </div>
      )}
      <ErrorNote error={actionError} />

      {app.books.length > 0 && (
        <ul className="file__books">
          {app.books.map((b) => (
            <li key={b.id}>
              <Icon name="home" size={16} />
              <span>
                {b.kind === 'ISSUE_NEW' ? 'New book' : 'Old family book'} <span className="mono">{b.residenceBookNo}</span>:{' '}
                {BOOK_STATUS[b.status].label.toLowerCase()}
                {b.kind !== 'ISSUE_NEW' && b.address && ` at ${b.address.commune.nameEn}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Timing timeline={app.timeline} />

      <Heading level={4} kh="ប្រវត្តិ">
        History
      </Heading>
      <ol className="history">
        {app.events.map((e, i) => (
          <li key={i} className="history__item">
            <span className="history__time">{time(e.at)}</span>
            <span>
              <strong>{e.actor === 'citizen' ? 'Citizen' : e.actor === 'system' ? 'Lumnov' : e.actor}</strong>{' '}
              {EVENT_LABEL[e.type] ?? e.type}
              {e.detail && <span className="history__detail">{e.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
    </article>
  );
}
