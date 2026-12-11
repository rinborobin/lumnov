// Small shared pieces: icons, status, names, headings, addresses, times.

const ICONS = {
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  home: (
    <>
      <path d="M4 11.5L12 5l8 6.5" />
      <path d="M6.5 10v9h11v-9" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0113 0C18.5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.8" r="2.3" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.5l7 2.8v5.4c0 4.4-3 7.7-7 8.8-4-1.1-7-4.4-7-8.8V6.3z" />
      <path d="M9 12l2 2 4-4.2" />
    </>
  ),
  warning: (
    <>
      <path d="M12 4.5l8.5 15h-17z" />
      <path d="M12 10v4.2M12 17v.2" />
    </>
  ),
  arrow: <path d="M4 12h15M14 7l5 5-5 5" />,
  down: <path d="M12 4v15M7 14l5 5 5-5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.4 3.9-5 7-5s5.8 1.6 7 5" />
    </>
  ),
};

// Decorative by default (aria-hidden). Pass label when the icon carries meaning on its own.
export function Icon({ name, size = 20, label }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      {ICONS[name]}
    </svg>
  );
}

export const STATUS = {
  DRAFT: { label: 'Not submitted', tone: 'muted', icon: 'clock' },
  SUBMITTED: { label: 'Waiting for the commune', tone: 'royal', icon: 'clock' },
  APPROVED: { label: 'Updating the registry', tone: 'royal', icon: 'clock' },
  COMPLETED: { label: 'Moved', tone: 'seal', icon: 'check' },
  FAILED: { label: 'Registry step failed', tone: 'amber', icon: 'warning' },
  REJECTED: { label: 'Rejected', tone: 'stamp', icon: 'x' },
  CANCELLED: { label: 'Withdrawn', tone: 'muted', icon: 'x' },
};

export function StatusPill({ status }) {
  const s = STATUS[status] ?? { label: status, tone: 'muted', icon: 'clock' };
  return (
    <span className={`pill pill--${s.tone}`}>
      <Icon name={s.icon} size={16} />
      {s.label}
    </span>
  );
}

export const RELATIONSHIP = { HEAD: 'Head', SPOUSE: 'Spouse', CHILD: 'Child', RELATIVE: 'Relative', OTHER: 'Other' };

const capitalize = (s = '') => s.charAt(0) + s.slice(1).toLowerCase();
// Cambodian order: family name first.
export const nameEn = (p) => `${p.lastNameEn} ${capitalize(p.firstNameEn)}`;
export const nameKh = (p) => `${p.lastNameKh} ${p.firstNameKh}`;

// Khmer first, English under it, as on Cambodian official forms.
export function Heading({ level = 2, kh, children, id }) {
  const Tag = `h${level}`;
  return (
    <Tag className={`heading heading--${level}`} id={id}>
      <span className="heading__kh" lang="km">
        {kh}
      </span>
      <span className="heading__en">{children}</span>
    </Tag>
  );
}

export function Address({ place }) {
  const { address, houseNo, street, villageCode } = place;
  const firstLine = [houseNo && `House ${houseNo}`, street].filter(Boolean).join(', ');
  if (!address) {
    return <p className="address__line">{firstLine || 'No house number'}, village code {villageCode}</p>;
  }
  return (
    <div className="address">
      {firstLine && <p className="address__line">{firstLine}</p>}
      <p className="address__line address__line--strong">
        {address.village.nameEn}, {address.commune.nameEn}
      </p>
      <p className="address__line">
        {address.district.nameEn}, {address.province.nameEn}
      </p>
      <p className="address__kh" lang="km">
        {address.village.nameKh} {address.commune.nameKh} {address.district.nameKh} {address.province.nameKh}
      </p>
    </div>
  );
}

export const time = (iso) =>
  iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Phnom_Penh' }) : '';

// "under a second", "42 s", "3 min 5 s", "2 h 10 min", "3 days 4 h"
export function elapsed(fromIso, toIso) {
  const s = (new Date(toIso) - new Date(fromIso)) / 1000;
  if (s < 1) return 'under a second';
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${Math.round(s % 60)} s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}

const TIMING_STEPS = [
  ['started', 'submitted', 'Consent to submitted'],
  ['submitted', 'approved', 'Commune review'],
  ['approved', 'registered', 'Registry update through CamDX'],
  ['registered', 'bookReady', 'Residence book printed'],
  ['bookReady', 'bookCollected', 'Book collected'],
];

// How long each step took, from the application's timestamps.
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

export function ErrorNote({ error }) {
  if (!error) return null;
  return (
    <p className="note note--stamp" role="alert">
      <Icon name="warning" />
      <span>{error.message}</span>
    </p>
  );
}
