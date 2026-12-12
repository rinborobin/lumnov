import { useState } from 'react';
import { Address } from '../../components/Address.jsx';
import { Heading } from '../../components/Heading.jsx';
import { Icon } from '../../components/Icon.jsx';
import { ErrorNote, Note } from '../../components/Note.jsx';
import { StatusPill } from '../../components/StatusPill.jsx';
import { Timing } from '../../components/Timing.jsx';
import { nameEn, nameKh, time } from '../../lib/format.js';
import { actorLabel, BOOK_STATUS, EVENT_LABEL, RELATIONSHIP } from '../../lib/labels.js';
import { transfer } from '../../lib/transfer.js';
import { usePoll } from '../../lib/usePoll.js';

// One move, as the officer sees it: who, from → to, warnings, the decision, books, timing, history.
export function MoveFile({ id, officer }) {
  const { data: app, error, refresh } = usePoll(() => transfer.application(id), [id], 2000);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  if (!app) {
    return (
      <div className="file">
        <ErrorNote error={error} />
      </div>
    );
  }

  async function act(action, extra) {
    setBusy(action);
    setActionError(null);
    try {
      await transfer.decide(id, action, officer.id, extra);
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
        <Note icon="user">
          {nameEn(newHead)} becomes head of {app.origin.householdId} in the old commune.
        </Note>
      )}
      {app.warnings.map((w) => (
        <Note key={w.code} tone="amber">
          {w.message}. Not a reason to refuse; remind the citizen to renew it.
        </Note>
      ))}
      {app.status === 'FAILED' && (
        <Note tone="amber">
          The {app.error.step} step did not finish: {app.error.message}. Running it again is safe: finished steps are not
          repeated.
        </Note>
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
            <button
              type="button"
              className="button button--danger"
              disabled={!reason.trim() || Boolean(busy)}
              onClick={() => act('reject', { reason })}
            >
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
              <strong>{actorLabel(e.actor)}</strong> {EVENT_LABEL[e.type] ?? e.type}
              {e.detail && <span className="history__detail">{e.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
    </article>
  );
}
