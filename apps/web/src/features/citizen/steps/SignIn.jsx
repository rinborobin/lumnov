import { Heading } from '../../../components/Heading.jsx';
import { nameEn, nameKh } from '../../../lib/format.js';

// Stand-in for CamDigiKey: pick one of the demo identities (services/transfer/src/demo.js).
export function SignIn({ citizens, onPick }) {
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
