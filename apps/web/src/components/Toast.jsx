import { useEffect } from 'react';

// One-line message at the bottom of the screen, announced politely, gone after 6 s.
export function Toast({ message, onClear }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onClear, 6000);
    return () => clearTimeout(timer);
  }, [message, onClear]);

  return (
    <div className="toast" role="status" aria-live="polite">
      {message && <p className="toast__body">{message}</p>}
    </div>
  );
}
