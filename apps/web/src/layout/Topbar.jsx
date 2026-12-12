import { VIEWS } from '../lib/router.js';

// Brand, view switcher (Stage / Citizen / Office / CamDX), and whatever sits on the right (children).
export function Topbar({ view, children }) {
  return (
    <header className="topbar">
      <p className="brand">
        <span className="brand__name">Lumnov</span>
        <span className="brand__kh" lang="km">
          ផ្លាស់ប្តូរទីលំនៅ
        </span>
      </p>
      <nav className="views" aria-label="View">
        {VIEWS.map(([key, label]) => (
          <a
            key={key}
            href={`#/${key}`}
            className={`views__item ${view === key ? 'is-active' : ''}`}
            aria-current={view === key ? 'page' : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      {children}
    </header>
  );
}
