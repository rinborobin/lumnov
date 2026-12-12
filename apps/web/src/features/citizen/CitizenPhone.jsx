import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon.jsx';
import './citizen.css';
import { Consent } from './steps/Consent.jsx';
import { CurrentHome } from './steps/CurrentHome.jsx';
import { MoveStatus } from './steps/MoveStatus.jsx';
import { NewAddress } from './steps/NewAddress.jsx';
import { Review } from './steps/Review.jsx';
import { SignIn } from './steps/SignIn.jsx';
import { useGazetteer } from './useGazetteer.js';

const STEPS = [
  ['signin', 'Sign in'],
  ['consent', 'Consent'],
  ['home', 'Current home'],
  ['address', 'New address'],
  ['review', 'Review'],
];
const EMPTY_CHOICE = { villageCode: '', houseNo: '', street: '', tenure: 'RENTER', newHeadIdNumber: '' };

// The citizen's phone. Steps: sign in → consent → current home → new address → review, then the
// status of the move. `choice` collects the answers across steps until the move is submitted.
export function CitizenPhone({ citizens, onFocus }) {
  const [person, setPerson] = useState(null);
  const [step, setStep] = useState('signin');
  const [application, setApplication] = useState(null);
  const [choice, setChoice] = useState(EMPTY_CHOICE);
  const gazetteer = useGazetteer(application?.id);

  useEffect(() => {
    if (application) onFocus(application.id); // highlight its rows in the CamDX pane
  }, [application, onFocus]);

  function openApplication(app) {
    setApplication(app);
    setStep(app.status === 'DRAFT' ? 'home' : 'status');
  }

  function signOut() {
    setPerson(null);
    setApplication(null);
    setChoice(EMPTY_CHOICE);
    setStep('signin');
  }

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
      <StepIndicator current={STEPS.findIndex(([key]) => key === step)} />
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
        {step === 'home' && (
          <CurrentHome application={application} choice={choice} setChoice={setChoice} onNext={() => setStep('address')} />
        )}
        {step === 'address' && (
          <NewAddress
            gazetteer={gazetteer}
            choice={choice}
            setChoice={setChoice}
            onBack={() => setStep('home')}
            onNext={() => setStep('review')}
          />
        )}
        {step === 'review' && (
          <Review
            application={application}
            gazetteer={gazetteer}
            choice={choice}
            onBack={() => setStep('address')}
            onSubmitted={openApplication}
          />
        )}
        {step === 'status' && <MoveStatus applicationId={application.id} onDone={signOut} />}
      </div>
    </div>
  );
}

// 1 ── 2 ── 3 ── 4 ── 5. Hidden on the status screen (current = -1).
function StepIndicator({ current }) {
  if (current < 0) return null;
  return (
    <ol className="steps" aria-label={`Step ${current + 1} of ${STEPS.length}`}>
      {STEPS.map(([key, label], i) => (
        <li
          key={key}
          className={`steps__item ${i < current ? 'is-done' : ''} ${i === current ? 'is-current' : ''}`}
          aria-current={i === current ? 'step' : undefined}
        >
          <span className="steps__number" aria-hidden="true">
            {i < current ? <Icon name="check" size={14} /> : i + 1}
          </span>
          <span className="visually-hidden">{label}</span>
        </li>
      ))}
    </ol>
  );
}
