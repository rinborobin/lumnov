import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Global styles first; each feature imports its own CSS after these.
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
