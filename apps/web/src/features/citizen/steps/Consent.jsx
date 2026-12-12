import { useState } from 'react';
import { Heading } from '../../../components/Heading.jsx';
import { ErrorNote } from '../../../components/Note.jsx';
import { nameEn } from '../../../lib/format.js';
import { OPEN_STATUSES } from '../../../lib/labels.js';
import { transfer } from '../../../lib/transfer.js';

// What is shared, with whom, for how long. Agreeing starts the application: the server checks the
// identity with GDI and loads the current household (both through CamDX).
export function Consent({ person, onStarted, onBack }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      onStarted(await transfer.startApplication(person));
    } catch (err) {
      if (err.code === 409) {
        // Already has an open application: continue that one.
        const open = (await transfer.applicationsOf(person.idNumber)).find((a) => OPEN_STATUSES.includes(a.status));
        if (open) return onStarted(await transfer.application(open.id));
      }
      setError(err);
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="consent-title">
      <Heading kh="ការយល់ព្រម" id="consent-title">
        Share your registry record
      </Heading>
      <p className="lede">
        Signed in as <strong>{nameEn(person)}</strong>. To move your residence, the communes need your record from the
        national registry.
      </p>
      <dl className="facts">
        <div className="facts__row">
          <dt>What is shared</dt>
          <dd>Your identity details and household record at the General Department of Identification (GDI)</dd>
        </div>
        <div className="facts__row">
          <dt>Who sees it</dt>
          <dd>Your current commune and your new commune, through CamDX</dd>
        </div>
        <div className="facts__row">
          <dt>For how long</dt>
          <dd>Until this move is finished, rejected or withdrawn. After that, CamDX refuses any access under it.</dd>
        </div>
      </dl>
      <label className="check">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>I agree to share my registry record for this move</span>
      </label>
      <ErrorNote error={error} />
      <div className="actions">
        <button type="button" className="button button--quiet" onClick={onBack}>
          Back
        </button>
        <button type="button" className="button button--primary" disabled={!agreed || busy} onClick={start}>
          {busy ? 'Checking with GDI…' : 'Agree and continue'}
        </button>
      </div>
    </section>
  );
}
