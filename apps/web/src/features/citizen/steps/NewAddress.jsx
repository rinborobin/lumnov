import { useEffect, useState } from 'react';
import { Heading } from '../../../components/Heading.jsx';
import { ErrorNote } from '../../../components/Note.jsx';

const LEVELS = [
  ['province', 'Province or capital'],
  ['district', 'District'],
  ['commune', 'Commune'],
  ['village', 'Village'],
];
const TENURES = [
  ['RENTER', 'I rent'],
  ['OWNER', 'I own'],
];

// Province → district → commune → village, each list from the GDI gazetteer. Choosing a level
// clears the levels below it.
export function NewAddress({ gazetteer, choice, setChoice, onBack, onNext }) {
  const v = choice.villageCode;
  const [codes, setCodes] = useState({ province: v.slice(0, 2), district: v.slice(0, 4), commune: v.slice(0, 6), village: v });
  const [lists, setLists] = useState({}); // parent code ('' = provinces) → rows
  const [error, setError] = useState(null);
  const parentOf = { province: '', district: codes.province, commune: codes.district, village: codes.commune };

  useEffect(() => {
    let cancelled = false;
    for (const [level] of LEVELS) {
      const parent = parentOf[level];
      if (level !== 'province' && !parent) continue;
      gazetteer
        .list(parent)
        .then((rows) => !cancelled && setLists((l) => ({ ...l, [parent]: rows })))
        .catch((err) => !cancelled && setError(err));
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes.province, codes.district, codes.commune, gazetteer]);

  function pick(level, code) {
    const order = LEVELS.map(([l]) => l);
    const next = { ...codes, [level]: code };
    order.slice(order.indexOf(level) + 1).forEach((l) => (next[l] = ''));
    setCodes(next);
    setChoice({ ...choice, villageCode: next.village });
  }

  const set = (field) => (e) => setChoice({ ...choice, [field]: e.target.value });

  return (
    <section aria-labelledby="address-title">
      <Heading kh="ទីលំនៅថ្មី" id="address-title">
        Your new address
      </Heading>
      <div className="form">
        {LEVELS.map(([level, label]) => {
          const parent = parentOf[level];
          const disabled = level !== 'province' && !parent;
          return (
            <label key={level} className="field">
              <span className="field__label">{label}</span>
              <select className="input" value={codes[level]} disabled={disabled} onChange={(e) => pick(level, e.target.value)}>
                <option value="">{disabled ? 'Choose the level above first' : 'Choose…'}</option>
                {(lists[parent] ?? []).map((g) => (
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
            <span className="field__label">
              House number <span className="muted">(optional)</span>
            </span>
            <input className="input" value={choice.houseNo} maxLength={100} onChange={set('houseNo')} />
          </label>
          <label className="field">
            <span className="field__label">
              Street <span className="muted">(optional)</span>
            </span>
            <input className="input" value={choice.street} maxLength={100} onChange={set('street')} />
          </label>
        </div>
        <fieldset className="fieldset fieldset--inline">
          <legend>Do you own or rent this home?</legend>
          {TENURES.map(([value, label]) => (
            <label key={value} className="radio">
              <input type="radio" name="tenure" value={value} checked={choice.tenure === value} onChange={set('tenure')} />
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
