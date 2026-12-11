import Database from 'better-sqlite3';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS applications (
  id                  TEXT PRIMARY KEY,  -- MV-0001; also the X-Request-Id for every CamDX call
  idNumber            TEXT NOT NULL,
  citizen             TEXT NOT NULL,     -- JSON: KYC from sign-in
  status              TEXT NOT NULL CHECK (status IN
                        ('DRAFT', 'SUBMITTED', 'APPROVED', 'COMPLETED', 'FAILED', 'REJECTED', 'CANCELLED')),
  consentActive       INTEGER NOT NULL,
  consentGivenAt      TEXT,
  consentClosedAt     TEXT,
  identity            TEXT,              -- JSON: GDI verify result
  origin              TEXT,              -- JSON: current household from GDI, with address names
  destination         TEXT,              -- JSON: new address, with names
  destinationCommune  TEXT,              -- 6-digit code: which commune officer sees it
  newHeadIdNumber     TEXT,
  moveOut             TEXT,              -- JSON: GDI move-out result
  moveIn              TEXT,              -- JSON: GDI move-in result
  warnings            TEXT NOT NULL DEFAULT '[]',
  error               TEXT,              -- JSON: { step, code, message } of the last failure
  reason              TEXT,              -- why it was rejected
  decidedBy           TEXT,
  createdAt           TEXT NOT NULL,
  updatedAt           TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS applications_by_person ON applications (idNumber);
CREATE INDEX IF NOT EXISTS applications_by_commune ON applications (destinationCommune);

-- Paper follows the registry: after a move, the communes update the physical residence books.
--   ISSUE_NEW         new commune prints the mover's new book (OPEN → READY printed → DONE collected)
--   REISSUE_NEW_HEAD  old commune reprints the family's book with the new head (same steps)
--   REMOVE_MEMBER     old commune strikes the mover from the family's book when they visit (OPEN → DONE)
--   CANCEL_BOOK       old household closed: its book is cancelled when returned (OPEN → DONE)
CREATE TABLE IF NOT EXISTS book_tasks (
  id               INTEGER PRIMARY KEY,
  applicationId    TEXT NOT NULL REFERENCES applications (id),
  commune          TEXT NOT NULL,  -- 6-digit code of the office that does it
  kind             TEXT NOT NULL CHECK (kind IN ('ISSUE_NEW', 'REISSUE_NEW_HEAD', 'REMOVE_MEMBER', 'CANCEL_BOOK')),
  householdId      TEXT NOT NULL,
  residenceBookNo  TEXT,
  status           TEXT NOT NULL CHECK (status IN ('OPEN', 'READY', 'DONE')),
  details          TEXT NOT NULL,  -- JSON: citizen, address, newHead
  createdAt        TEXT NOT NULL,
  readyAt          TEXT,
  doneAt           TEXT,
  doneBy           TEXT
);
CREATE INDEX IF NOT EXISTS book_tasks_by_commune ON book_tasks (commune, status);

CREATE TABLE IF NOT EXISTS events (
  id             INTEGER PRIMARY KEY,
  applicationId  TEXT NOT NULL REFERENCES applications (id),
  at             TEXT NOT NULL,
  actor          TEXT NOT NULL,
  type           TEXT NOT NULL,
  detail         TEXT
);
`;

export function openDb(file = ':memory:') {
  const db = new Database(file);
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

export function clearAll(db) {
  db.exec('DELETE FROM events; DELETE FROM book_tasks; DELETE FROM applications;');
}
