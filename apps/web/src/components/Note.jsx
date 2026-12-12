import { Icon } from './Icon.jsx';

// A short callout with an icon. tone: 'info' (blue), 'amber' (warning), 'stamp' (error).
export function Note({ tone = 'info', icon = 'warning', role, children }) {
  return (
    <p className={tone === 'info' ? 'note' : `note note--${tone}`} role={role}>
      <Icon name={icon} />
      <span>{children}</span>
    </p>
  );
}

// An error from the API, in the same place the action happened.
export function ErrorNote({ error }) {
  if (!error) return null;
  return (
    <Note tone="stamp" role="alert">
      {error.message}
    </Note>
  );
}
