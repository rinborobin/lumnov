import { elapsed } from '../lib/format.js';
import { TIMING_STEPS } from '../lib/labels.js';

// "How long it took": one row per finished step of application.timeline, then the total.
export function Timing({ timeline }) {
  const rows = TIMING_STEPS.filter(([from, to]) => timeline[from] && timeline[to]);
  if (rows.length === 0) return null;
  const last = rows[rows.length - 1][1];
  return (
    <section className="timing" aria-label="How long it took">
      <h3 className="subhead">How long it took</h3>
      <dl className="timing__list">
        {rows.map(([from, to, label]) => (
          <div key={label} className="timing__row">
            <dt>{label}</dt>
            <dd>{elapsed(timeline[from], timeline[to])}</dd>
          </div>
        ))}
        <div className="timing__row timing__row--total">
          <dt>Total</dt>
          <dd>{elapsed(timeline.started, timeline[last])}</dd>
        </div>
      </dl>
    </section>
  );
}
