import { Address } from '../../../components/Address.jsx';
import { Heading } from '../../../components/Heading.jsx';
import { Icon } from '../../../components/Icon.jsx';
import { nameEn } from '../../../lib/format.js';
import { RELATIONSHIP } from '../../../lib/labels.js';

// The household GDI has on record. A head leaving others behind must name the next head
// (GDI rule 4), so we ask for it here rather than let the officer find out.
export function CurrentHome({ application, choice, setChoice, onNext }) {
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
