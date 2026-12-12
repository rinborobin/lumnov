// Every status, code and event the services send, with the words the UI shows for it.
// Change wording here, not in components. Khmer headings live next to their English text
// in the components (they are layout, not data).

// ----- applications (services/transfer/src/workflow.js) -----

export const STATUS = {
  DRAFT: { label: 'Not submitted', tone: 'muted', icon: 'clock' },
  SUBMITTED: { label: 'Waiting for the commune', tone: 'royal', icon: 'clock' },
  APPROVED: { label: 'Updating the registry', tone: 'royal', icon: 'clock' },
  COMPLETED: { label: 'Moved', tone: 'seal', icon: 'check' },
  FAILED: { label: 'Registry step failed', tone: 'amber', icon: 'warning' },
  REJECTED: { label: 'Rejected', tone: 'stamp', icon: 'x' },
  CANCELLED: { label: 'Withdrawn', tone: 'muted', icon: 'x' },
};

// Still in progress: the citizen continues it instead of starting a new one.
export const OPEN_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'FAILED'];

export const EVENT_LABEL = {
  CONSENT_GIVEN: 'gave consent',
  IDENTITY_VERIFIED: 'confirmed the identity with GDI',
  RESIDENCE_LOADED: 'loaded the current household from GDI',
  SUBMITTED: 'submitted the move',
  NEW_HEAD_CHOSEN: 'named the next household head',
  APPROVED: 'approved',
  MOVED_OUT: 'ended the old registration',
  MOVED_IN: 'registered the new address',
  COMPLETED: 'completed the move',
  CONSENT_CLOSED: 'closed the consent',
  REJECTED: 'rejected',
  CANCELLED: 'withdrew the move',
  FAILED: 'stopped at a failed registry step',
  RETRY: 'ran the registry steps again',
  BOOKS_QUEUED: 'queued the residence books',
  BOOK_PRINTED: 'printed a residence book',
  BOOK_DONE: 'finished a residence book',
};

export const actorLabel = (actor) => ({ citizen: 'Citizen', system: 'Lumnov' })[actor] ?? actor;

// Rows of "How long it took": [from milestone, to milestone, label] (application.timeline).
export const TIMING_STEPS = [
  ['started', 'submitted', 'Consent to submitted'],
  ['submitted', 'approved', 'Commune review'],
  ['approved', 'registered', 'Registry update through CamDX'],
  ['registered', 'bookReady', 'Residence book printed'],
  ['bookReady', 'bookCollected', 'Book collected'],
];

// ----- registry (gdi-hub) -----

export const RELATIONSHIP = { HEAD: 'Head', SPOUSE: 'Spouse', CHILD: 'Child', RELATIVE: 'Relative', OTHER: 'Other' };

// Fields GDI can report as not matching the sign-in details.
export const FIELD_NAMES = {
  firstNameEn: 'first name in English',
  lastNameEn: 'family name in English',
  firstNameKh: 'first name in Khmer',
  lastNameKh: 'family name in Khmer',
  gender: 'sex',
  dob: 'date of birth',
};

// ----- residence books (book_tasks) -----

export const BOOK_STATUS = {
  OPEN: { label: 'To do', tone: 'royal' },
  READY: { label: 'Ready to collect', tone: 'amber' },
  DONE: { label: 'Done', tone: 'seal' },
};

// ----- CamDX exchange log (camdx-gateway) -----

export const CLIENT_LABEL = {
  'CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER': 'Lumnov',
  'CAMBODIA/GOV/MOP/IDPOOR': 'IDPoor',
};

export const CONSENT_LABEL = { ok: 'consent checked', skipped: 'consent check off', missing: 'no active consent' };
