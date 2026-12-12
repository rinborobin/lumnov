import { useEffect, useState } from 'react';
import { Address } from '../../../components/Address.jsx';
import { Heading } from '../../../components/Heading.jsx';
import { Icon } from '../../../components/Icon.jsx';
import { ErrorNote, Note } from '../../../components/Note.jsx';
import { nameEn } from '../../../lib/format.js';
import { transfer } from '../../../lib/transfer.js';

// From → to, the new head if any, and what happens next. Submitting sends it to the new commune.
export function Review({ application, gazetteer, choice, onBack, onSubmitted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [destination, setDestination] = useState(null);
  const newHead = application.origin.members.find((m) => m.idNumber === choice.newHeadIdNumber);

  useEffect(() => {
    gazetteer.addressOf(choice.villageCode).then(setDestination).catch(setError);
  }, [gazetteer, choice.villageCode]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const submitted = await transfer.submit(application.id, {
        villageCode: choice.villageCode,
        houseNo: choice.houseNo || undefined,
        street: choice.street || undefined,
        tenure: choice.tenure,
        newHeadIdNumber: choice.newHeadIdNumber || undefined,
      });
      onSubmitted(submitted);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="review-title">
      <Heading kh="ពិនិត្យ" id="review-title">
        Check your move
      </Heading>
      <div className="move">
        <div className="place">
          <Icon name="home" />
          <div>
            <p className="place__label">From</p>
            <Address place={application.origin} />
          </div>
        </div>
        <div className="move__arrow">
          <Icon name="down" />
        </div>
        <div className="place">
          <Icon name="pin" />
          <div>
            <p className="place__label">To</p>
            {destination ? (
              <Address place={{ ...choice, address: destination }} />
            ) : (
              <p className="address__line">Village {choice.villageCode}</p>
            )}
            <p className="address__line muted">{choice.tenure === 'RENTER' ? 'Rented' : 'Owned'}</p>
          </div>
        </div>
      </div>
      {newHead && (
        <Note icon="user">
          {nameEn(newHead)} becomes head of household {application.origin.householdId}.
        </Note>
      )}
      <p className="hint">
        The {destination?.commune?.nameEn ?? 'new'} commune office checks your move. When they approve it, GDI ends your old
        registration and records the new one. You don’t visit your old commune.
      </p>
      <ErrorNote error={error} />
      <div className="actions">
        <button type="button" className="button button--quiet" onClick={onBack}>
          Back
        </button>
        <button type="button" className="button button--primary" disabled={busy} onClick={submit}>
          {busy ? 'Submitting…' : 'Submit move'}
        </button>
      </div>
    </section>
  );
}
