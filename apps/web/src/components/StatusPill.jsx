import { STATUS } from '../lib/labels.js';
import { Icon } from './Icon.jsx';

// Application status as icon + words (never colour alone).
export function StatusPill({ status }) {
  const s = STATUS[status] ?? { label: status, tone: 'muted', icon: 'clock' };
  return (
    <span className={`pill pill--${s.tone}`}>
      <Icon name={s.icon} size={16} />
      {s.label}
    </span>
  );
}

// Plain tone + words, for statuses without an icon (residence books).
export function Pill({ tone, children }) {
  return <span className={`pill pill--${tone}`}>{children}</span>;
}
