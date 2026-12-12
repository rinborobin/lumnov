// Every call the web app makes, in one place. Routes, bodies and response shapes: docs/API.md
// (the server side is services/transfer/src/app.js).
import { request } from './api.js';

const post = (path, body) => request(path, { method: 'POST', body });
const q = encodeURIComponent;

export const transfer = {
  // Sign-in stand-ins: { citizens: [kyc + scenario], officers: [{ id, name, commune, communeEn, communeKh }] }
  identities: () => request('/demo/identities'),

  // ----- citizen -----
  // Starts with consent; the server checks identity with GDI and loads the current household.
  startApplication: ({ idNumber, ...kyc }) => post('/applications', { idNumber, kyc, consent: true }),
  application: (id) => request(`/applications/${q(id)}`),
  applicationsOf: (idNumber) => request(`/applications?idNumber=${q(idNumber)}`),
  // choice: { villageCode, houseNo?, street?, tenure, newHeadIdNumber? }
  submit: (id, choice) => post(`/applications/${q(id)}/submit`, choice),
  cancel: (id) => post(`/applications/${q(id)}/cancel`),
  // Children of a gazetteer code ('' = provinces), read under the application's consent.
  gazetteer: (applicationId, parent = '') =>
    request(`/gazetteer?applicationId=${q(applicationId)}${parent ? `&parent=${q(parent)}` : ''}`),

  // ----- commune office -----
  incoming: (commune) => request(`/applications?commune=${q(commune)}`),
  // action: 'approve' | 'reject' (extra: { reason }) | 'retry'
  decide: (id, action, officerId, extra = {}) => post(`/applications/${q(id)}/${action}`, { officerId, ...extra }),
  bookTasks: (commune) => request(`/book-tasks?commune=${q(commune)}`),
  // action: 'printed' | 'done'
  markBook: (taskId, action, officerId) => post(`/book-tasks/${q(taskId)}/${action}`, { officerId }),

  // ----- CamDX and demo controls -----
  exchangeLog: () => request('/exchange-log'),
  resetDemo: () => post('/demo/reset'),
  // kind: 'unknown-client' | 'closed-consent'
  probe: (kind, applicationId) => post('/demo/probe', { kind, applicationId }),
};
