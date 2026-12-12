import { useState } from 'react';
import { Address } from '../../../components/Address.jsx';
import { Heading } from '../../../components/Heading.jsx';
import { Icon } from '../../../components/Icon.jsx';
import { ErrorNote, Note } from '../../../components/Note.jsx';
import { StatusPill } from '../../../components/StatusPill.jsx';
import { Timing } from '../../../components/Timing.jsx';
import { time } from '../../../lib/format.js';
import { FIELD_NAMES, OPEN_STATUSES } from '../../../lib/labels.js';
import { transfer } from '../../../lib/transfer.js';
import { usePoll } from '../../../lib/usePoll.js';
import { NewBookNote, OldBookNote } from '../BookNotes.jsx';

// After submitting: outcome, progress tracker, residence books, warnings, timing, consent.
// Polls every 2 s so the officer's decision shows up without a reload.
export function MoveStatus({ applicationId, onDone }) {
  const { data: app, error, refresh } = usePoll(() => transfer.application(applicationId), [applicationId], 2000);
  const [busy, setBusy] = useState(false);
  if (!app) return <ErrorNote error={error} />;

  const office = app.destination?.address?.commune.nameEn ?? 'the new';
  const newBook = app.books.find((b) => b.kind === 'ISSUE_NEW');
  const oldBook = app.books.find((b) => b.kind !== 'ISSUE_NEW');

  async function withdraw() {
    if (!window.confirm('Withdraw this move? Your consent closes and nothing changes in the registry.')) return;
    setBusy(true);
    await transfer.cancel(app.id).catch(() => null);
    await refresh();
    setBusy(false);
  }

  return (
    <section aria-labelledby="status-title">
      <Heading kh="ស្ថានភាព" id="status-title">
        Your move
      </Heading>
      <p className="status-line">
        <span className="mono">{app.id}</span>
        <StatusPill status={app.status} />
      </p>

      <Outcome app={app} />
      {!['REJECTED', 'CANCELLED'].includes(app.status) && <Tracker app={app} office={office} newBook={newBook} />}

      {newBook && <NewBookNote book={newBook} office={office} />}
      {oldBook && <OldBookNote book={oldBook} />}
      {app.warnings.map((w) => (
        <Note key={w.code} tone="amber">
          {w.message}. Your move still goes through; renew it at your commune office.
        </Note>
      ))}

      <Timing timeline={app.timeline} />

      <p className="consent-line">
        <Icon name="shield" />
        {app.consent.active
          ? `Consent active since ${time(app.consent.givenAt)}. It closes when this move closes.`
          : `Consent closed at ${time(app.consent.closedAt)}. No one can read your record under ${app.id} any more.`}
      </p>

      <div className="actions">
        {['DRAFT', 'SUBMITTED'].includes(app.status) && (
          <button type="button" className="button button--danger-quiet" disabled={busy} onClick={withdraw}>
            Withdraw move
          </button>
        )}
        {!OPEN_STATUSES.includes(app.status) && (
          <button type="button" className="button button--quiet" onClick={onDone}>
            Done
          </button>
        )}
      </div>
    </section>
  );
}

function Outcome({ app }) {
  switch (app.status) {
    case 'COMPLETED':
      return (
        <div className="outcome outcome--seal" role="status">
          <Icon name="check" size={28} />
          <div>
            <p className="outcome__title">You are registered at your new address</p>
            <Address place={app.destination} />
            <p className="hint">
              New household {app.moveIn.householdId}, from {app.moveIn.fromDate}.
            </p>
          </div>
        </div>
      );
    case 'REJECTED':
      return (
        <div className="outcome outcome--stamp" role="status">
          <Icon name="x" size={28} />
          <div>
            <p className="outcome__title">This move was rejected</p>
            {app.identity?.incorrectFields?.length ? (
              <p>
                Your sign-in details don’t match the national registry for:{' '}
                {app.identity.incorrectFields.map((f) => FIELD_NAMES[f] ?? f).join(', ')}. Ask your commune office to check
                your registry record, then start again.
              </p>
            ) : (
              <p>{app.reason}</p>
            )}
            <p className="hint">Nothing changed in the registry.</p>
          </div>
        </div>
      );
    case 'CANCELLED':
      return <Note icon="x">You withdrew this move. Nothing changed in the registry.</Note>;
    case 'FAILED':
      return <Note tone="amber">A registry step did not finish. The commune office will run it again; nothing is lost.</Note>;
    default:
      return null;
  }
}

// Each step done (green tick) or happening now (pulsing ring).
function Tracker({ app, office, newBook }) {
  const decided = ['APPROVED', 'COMPLETED', 'FAILED'].includes(app.status);
  const updating = app.status === 'APPROVED';
  const steps = [
    ['Submitted', app.status !== 'DRAFT', false],
    [`Checked by ${office} commune office`, decided, app.status === 'SUBMITTED'],
    ['Old registration ended in GDI', Boolean(app.moveOut), updating && !app.moveOut],
    ['Registered at your new address', Boolean(app.moveIn), updating && Boolean(app.moveOut)],
    ['Residence book printed', Boolean(newBook) && newBook.status !== 'OPEN', newBook?.status === 'OPEN'],
    ['Residence book collected', newBook?.status === 'DONE', newBook?.status === 'READY'],
  ];
  return (
    <ol className="track">
      {steps.map(([label, done, now]) => (
        <li key={label} className={`track__item ${done ? 'is-done' : ''} ${now ? 'is-now' : ''}`}>
          <span className="track__mark">{done && <Icon name="check" size={16} />}</span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}
