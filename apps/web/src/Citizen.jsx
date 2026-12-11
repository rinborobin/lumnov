import { useEffect, useState } from 'react';
import { api, usePoll } from './api.js';
import { Address, ErrorNote, Heading, Icon, nameEn, nameKh, RELATIONSHIP, StatusPill, time, Timing } from './ui.jsx';

const STEPS = [
  ['signin', 'Sign in'],
  ['consent', 'Consent'],
  ['home', 'Current home'],
  ['address', 'New address'],
  ['review', 'Review'],
];
const OPEN = ['DRAFT', 'SUBMITTED', 'APPROVED', 'FAILED'];
const FIELD_NAMES = {
  firstNameEn: 'first name in English',
  lastNameEn: 'family name in English',
  firstNameKh: 'first name in Khmer',
  lastNameKh: 'family name in Khmer',
  gender: 'sex',
  dob: 'date of birth',
};

// The citizen's phone: sign in, consent, check the current home, pick the new one, follow it.
export function Citizen({ citizens, onFocus }) {
  const [person, setPerson] = useState(null);
  const [step, setStep] = useState('signin');
  const [application, setApplication] = useState(null);
  const [choice, setChoice] = useState({ villageCode: '', houseNo: '', street: '', tenure: 'RENTER', newHeadIdNumber: '' });

  useEffect(() => {
    if (application) onFocus(application.id);
  }, [application, onFocus]);

  function openApplication(app) {
    setApplication(app);
    setStep(app.status === 'DRAFT' ? 'home' : 'status');
  }

  function signOut() {
    setPerson(null);
    setApplication(null);
    setChoice({ villageCode: '', houseNo: '', street: '', tenure: 'RENTER', newHeadIdNumber: '' });
    setStep('signin');
  }

  const stepIndex = STEPS.findIndex(([key]) => key === step);
  return (
    <div className="phone">
      <div className="phone__bar">
        <span>Lumnov</span>
        {person && (
          <button type="button" className="link-button" onClick={signOut}>
            Sign out
          </button>
        )}
      </div>
      {stepIndex >= 0 && (
        <ol className="steps" aria-label={`Step ${stepIndex + 1} of ${STEPS.length}`}>
          {STEPS.map(([key, label], i) => (
            <li key={key} className={`steps__item ${i < stepIndex ? 'is-done' : ''} ${i === stepIndex ? 'is-current' : ''}`} aria-current={i === stepIndex ? 'step' : undefined}>
              <span className="steps__number" aria-hidden="true">
                {i < stepIndex ? <Icon name="check" size={14} /> : i + 1}
              </span>
              <span className="visually-hidden">{label}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="phone__screen">
        {step === 'signin' && (
          <SignIn
            citizens={citizens}
            onPick={(p) => {
              setPerson(p);
              setStep('consent');
            }}
          />
        )}
        {step === 'consent' && <Consent person={person} onStarted={openApplication} onBack={signOut} />}
        {step === 'home' && <CurrentHome application={application} choice={choice} setChoice={setChoice} onNext={() => setStep('address')} />}
        {step === 'address' && (
          <NewAddress application={application} choice={choice} setChoice={setChoice} onBack={() => setStep('home')} onNext={() => setStep('review')} />
        )}
        {step === 'review' && (
          <Review application={application} choice={choice} onBack={() => setStep('address')} onSubmitted={openApplication} />
        )}
        {step === 'status' && <Status applicationId={application.id} onDone={signOut} />}
      </div>
    </div>
  );
}

function SignIn({ citizens, onPick }) {
  return (
    <section aria-labelledby="signin-title">
      <Heading kh="ផ្លាស់ប្តូរទីលំនៅ" id="signin-title">
        Move your residence
      </Heading>
      <p className="lede">Register at your new address without a relocation letter or a trip back to your old commune.</p>
      <h3 className="subhead">Sign in with CamDigiKey</h3>
      <p className="hint">Demo: pick a test identity instead of the real CamDigiKey sign-in.</p>
      <ul className="choices">
        {citizens.map((c) => (
          <li key={`${c.idNumber}-${c.firstNameEn}`}>
            <button type="button" className="choice" onClick={() => onPick(c)}>
              <span className="choice__kh" lang="km">
                {nameKh(c)}
              </span>
              <span className="choice__title">
                {nameEn(c)}
                {c.mismatch && <span className="tag">typo in name</span>}
              </span>
              <span className="choice__text">{c.scenario}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Consent({ person, onStarted, onBack }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const { idNumber, ...kyc } = person;
      onStarted(await api('/applications', { method: 'POST', body: { idNumber, kyc, consent: true } }));
    } catch (err) {
      if (err.code === 409) {
        // Already has an open application: continue that one.
        const mine = await api(`/applications?idNumber=${person.idNumber}`);
        const open = mine.find((a) => OPEN.includes(a.status));
        if (open) return onStarted(await api(`/applications/${open.id}`));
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

function CurrentHome({ application, choice, setChoice, onNext }) {
  const origin = application.origin;
  const others = origin.members.filter((m) => m.idNumber !== application.idNumber);
  const needsNewHead = origin.relationshipToHead === 'HEAD' && others.length > 0;

  return (
    <section aria-labelledby="home-title">
      <Heading kh="ទីលំនៅបច្ចុប្បន្ន" id="home-title">
        Your current home
      </Heading>
      <p className="verified">
        <Icon name="shield" />
        Identity confirmed by GDI
      </p>
      <div className="place">
        <Icon name="home" />
        <Address place={origin} />
      </div>
      <h3 className="subhead">Household {origin.householdId}</h3>
      <ul className="members">
        {origin.members.map((m) => (
          <li key={m.idNumber} className="members__item">
            <span>
              {nameEn(m)}
              {m.idNumber === application.idNumber && <span className="tag">you</span>}
            </span>
            <span className="members__role">{RELATIONSHIP[m.relationshipToHead]}</span>
          </li>
        ))}
      </ul>

      {needsNewHead && (
        <fieldset className="fieldset">
          <legend>You are the head of this household. Who takes over when you leave?</legend>
          {others.map((m) => (
            <label key={m.idNumber} className="radio">
              <input
                type="radio"
                name="newHead"
                value={m.idNumber}
                checked={choice.newHeadIdNumber === m.idNumber}
                onChange={() => setChoice({ ...choice, newHeadIdNumber: m.idNumber })}
              />
              <span>
                {nameEn(m)} <span className="muted">({RELATIONSHIP[m.relationshipToHead].toLowerCase()})</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <div className="actions">
        <button type="button" className="button button--primary" disabled={needsNewHead && !choice.newHeadIdNumber} onClick={onNext}>
          Choose new address
        </button>
      </div>
    </section>
  );
}

const LEVELS = [
  ['province', 'Province or capital'],
  ['district', 'District'],
  ['commune', 'Commune'],
  ['village', 'Village'],
];

// Province → district → commune → village, each list loaded from the GDI gazetteer through CamDX.
function NewAddress({ application, choice, setChoice, onBack, onNext }) {
  const initial = choice.villageCode;
  const [codes, setCodes] = useState({
    province: initial.slice(0, 2),
    district: initial.slice(0, 4),
    commune: initial.slice(0, 6),
    village: initial,
  });
  const [lists, setLists] = useState({});
  const [error, setError] = useState(null);

  const parentOf = { province: '', district: codes.province, commune: codes.district, village: codes.commune };
  useEffect(() => {
    LEVELS.forEach(([level]) => {
      const parent = parentOf[level];
      if (level !== 'province' && !parent) return;
      const key = `${level}:${parent}`;
      if (lists[key]) return;
      api(`/gazetteer?applicationId=${application.id}${parent ? `&parent=${parent}` : ''}`)
        .then((rows) => setLists((l) => ({ ...l, [key]: rows })))
        .catch(setError);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes.province, codes.district, codes.commune]);

  function pick(level, code) {
    const order = LEVELS.map(([l]) => l);
    const next = { ...codes, [level]: code };
    order.slice(order.indexOf(level) + 1).forEach((l) => (next[l] = ''));
    setCodes(next);
    setChoice({ ...choice, villageCode: next.village });
  }

  return (
    <section aria-labelledby="address-title">
      <Heading kh="ទីលំនៅថ្មី" id="address-title">
        Your new address
      </Heading>
      <div className="form">
        {LEVELS.map(([level, label]) => {
          const parent = parentOf[level];
          const rows = lists[`${level}:${parent}`] ?? [];
          const disabled = level !== 'province' && !parent;
          return (
            <label key={level} className="field">
              <span className="field__label">{label}</span>
              <select className="input" value={codes[level]} disabled={disabled} onChange={(e) => pick(level, e.target.value)}>
                <option value="">{disabled ? 'Choose the level above first' : 'Choose…'}</option>
                {rows.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.nameEn} ({g.nameKh})
                  </option>
                ))}
              </select>
            </label>
          );
        })}
        <div className="field-row">
          <label className="field">
            <span className="field__label">House number <span className="muted">(optional)</span></span>
            <input className="input" value={choice.houseNo} maxLength={100} onChange={(e) => setChoice({ ...choice, houseNo: e.target.value })} />
          </label>
          <label className="field">
            <span className="field__label">Street <span className="muted">(optional)</span></span>
            <input className="input" value={choice.street} maxLength={100} onChange={(e) => setChoice({ ...choice, street: e.target.value })} />
          </label>
        </div>
        <fieldset className="fieldset fieldset--inline">
          <legend>Do you own or rent this home?</legend>
          {[
            ['RENTER', 'I rent'],
            ['OWNER', 'I own'],
          ].map(([value, label]) => (
            <label key={value} className="radio">
              <input type="radio" name="tenure" value={value} checked={choice.tenure === value} onChange={() => setChoice({ ...choice, tenure: value })} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <ErrorNote error={error} />
      <div className="actions">
        <button type="button" className="button button--quiet" onClick={onBack}>
          Back
        </button>
        <button type="button" className="button button--primary" disabled={!codes.village} onClick={onNext}>
          Review my move
        </button>
      </div>
    </section>
  );
}

function Review({ application, choice, onBack, onSubmitted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [destination, setDestination] = useState(null);
  const newHead = application.origin.members.find((m) => m.idNumber === choice.newHeadIdNumber);

  // Names for the chosen village, one gazetteer level at a time (the transfer service caches them).
  useEffect(() => {
    const code = choice.villageCode;
    const list = (parent) => api(`/gazetteer?applicationId=${application.id}${parent ? `&parent=${parent}` : ''}`);
    Promise.all([list(''), list(code.slice(0, 2)), list(code.slice(0, 4)), list(code.slice(0, 6))])
      .then((levels) => {
        const [province, district, commune, village] = levels.map((rows, i) => rows.find((g) => g.code === code.slice(0, (i + 1) * 2)));
        setDestination({ province, district, commune, village });
      })
      .catch(setError);
  }, [application.id, choice.villageCode]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const body = {
        villageCode: choice.villageCode,
        houseNo: choice.houseNo || undefined,
        street: choice.street || undefined,
        tenure: choice.tenure,
        newHeadIdNumber: choice.newHeadIdNumber || undefined,
      };
      onSubmitted(await api(`/applications/${application.id}/submit`, { method: 'POST', body }));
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
        <p className="note">
          <Icon name="user" />
          <span>{nameEn(newHead)} becomes head of household {application.origin.householdId}.</span>
        </p>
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

// The paper book, printed from the registry record at the new commune.
function NewBookNote({ book, office }) {
  const number = <span className="mono">{book.residenceBookNo}</span>;
  if (book.status === 'READY') {
    return (
      <div className="book book--ready" role="status">
        <p className="book__title">Your residence book is ready</p>
        <p>
          Collect book {number} at the {office} commune office. Bring your ID card. This is your only visit.
        </p>
      </div>
    );
  }
  return (
    <div className="book">
      <p className="book__title">{book.status === 'DONE' ? 'Residence book collected' : 'Your residence book is being printed'}</p>
      <p>
        {book.status === 'DONE'
          ? <>You collected book {number} on {time(book.doneAt)}.</>
          : <>The {office} commune office prints book {number} from your new registry record.</>}
      </p>
    </div>
  );
}

// The family's old book is handled by the old commune, without the mover.
function OldBookNote({ book }) {
  const office = book.address?.commune.nameEn ?? 'old';
  const number = <span className="mono">{book.residenceBookNo}</span>;
  const text = {
    REMOVE_MEMBER: <>The {office} office removes you from your family’s book {number} when they next visit.</>,
    REISSUE_NEW_HEAD: book.newHead && (
      <>
        Your family collects a reissued book {number} with {nameEn(book.newHead)} as head at the {office} office.
      </>
    ),
    CANCEL_BOOK: <>Your old book {number} is no longer valid. Hand it in at the {office} office when convenient.</>,
  }[book.kind];
  return (
    <p className="note">
      <Icon name="home" />
      <span>
        {text} {book.status === 'DONE' ? 'Done.' : 'You don’t need to go back.'}
      </span>
    </p>
  );
}

function Status({ applicationId, onDone }) {
  const { data: app, error, refresh } = usePoll(() => api(`/applications/${applicationId}`), [applicationId], 2000);
  const [busy, setBusy] = useState(false);
  if (!app) return <ErrorNote error={error} />;

  const decided = ['APPROVED', 'COMPLETED', 'FAILED'].includes(app.status);
  const office = app.destination?.address?.commune.nameEn ?? 'the new';
  const newBook = app.books.find((b) => b.kind === 'ISSUE_NEW');
  const oldBook = app.books.find((b) => b.kind !== 'ISSUE_NEW');
  const track = [
    ['Submitted', app.status !== 'DRAFT', null],
    [`Checked by ${office} commune office`, decided, app.status === 'SUBMITTED' ? 'now' : null],
    ['Old registration ended in GDI', Boolean(app.moveOut), app.status === 'APPROVED' && !app.moveOut ? 'now' : null],
    ['Registered at your new address', Boolean(app.moveIn), app.status === 'APPROVED' && app.moveOut ? 'now' : null],
    ['Residence book printed', newBook && newBook.status !== 'OPEN', newBook?.status === 'OPEN' ? 'now' : null],
    ['Residence book collected', newBook?.status === 'DONE', newBook?.status === 'READY' ? 'now' : null],
  ];

  async function withdraw() {
    if (!window.confirm('Withdraw this move? Your consent closes and nothing changes in the registry.')) return;
    setBusy(true);
    await api(`/applications/${app.id}/cancel`, { method: 'POST' }).catch(() => null);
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

      {app.status === 'COMPLETED' && (
        <div className="outcome outcome--seal" role="status">
          <Icon name="check" size={28} />
          <div>
            <p className="outcome__title">You are registered at your new address</p>
            <Address place={app.destination} />
            <p className="hint">New household {app.moveIn.householdId}, from {app.moveIn.fromDate}.</p>
          </div>
        </div>
      )}
      {app.status === 'REJECTED' && (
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
      )}
      {app.status === 'CANCELLED' && (
        <p className="note">
          <Icon name="x" />
          <span>You withdrew this move. Nothing changed in the registry.</span>
        </p>
      )}
      {app.status === 'FAILED' && (
        <p className="note note--amber">
          <Icon name="warning" />
          <span>A registry step did not finish. The commune office will run it again; nothing is lost.</span>
        </p>
      )}

      {!['REJECTED', 'CANCELLED'].includes(app.status) && (
        <ol className="track">
          {track.map(([label, done, now]) => (
            <li key={label} className={`track__item ${done ? 'is-done' : ''} ${now ? 'is-now' : ''}`}>
              <span className="track__mark">{done ? <Icon name="check" size={16} /> : null}</span>
              <span>{label}</span>
            </li>
          ))}
        </ol>
      )}

      {newBook && <NewBookNote book={newBook} office={office} />}
      {oldBook && <OldBookNote book={oldBook} />}

      {app.warnings.map((w) => (
        <p key={w.code} className="note note--amber">
          <Icon name="warning" />
          <span>
            {w.message}. Your move still goes through; renew it at your commune office.
          </span>
        </p>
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
        {!OPEN.includes(app.status) && (
          <button type="button" className="button button--quiet" onClick={onDone}>
            Done
          </button>
        )}
      </div>
    </section>
  );
}
