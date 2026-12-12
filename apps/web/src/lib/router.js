import { useEffect, useState } from 'react';

// Views are hash routes (#/citizen) so every pane can be linked and the browser back button works.
// All panes stay mounted; the view only decides which ones show (see .stage[data-view] in layout.css),
// so switching tabs on a small screen never loses the citizen's progress.
export const VIEWS = [
  ['stage', 'Stage'],
  ['citizen', 'Citizen'],
  ['officer', 'Office'],
  ['camdx', 'CamDX'],
];

const read = () => {
  const v = window.location.hash.replace('#/', '');
  return VIEWS.some(([key]) => key === v) ? v : 'stage';
};

export function useHashView() {
  const [view, setView] = useState(read);
  useEffect(() => {
    const onChange = () => setView(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return view;
}
