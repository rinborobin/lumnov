import Database from 'better-sqlite3';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (
  client  TEXT PRIMARY KEY,  -- CAMBODIA/GOV/{MEMBER}/{SUBSYSTEM}
  name    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS access_rules (
  client       TEXT NOT NULL REFERENCES members (client),
  provider     TEXT NOT NULL,  -- {MEMBER}/{SUBSYSTEM}, e.g. MOI/GDI
  method       TEXT NOT NULL,
  pathPattern  TEXT NOT NULL   -- * = one path segment; a trailing * = one or more
);

CREATE TABLE IF NOT EXISTS exchange_log (
  id          INTEGER PRIMARY KEY,
  timestamp   TEXT NOT NULL,
  client      TEXT,
  provider    TEXT,
  method      TEXT NOT NULL,
  path        TEXT NOT NULL,
  requestId   TEXT,
  result      TEXT NOT NULL CHECK (result IN ('ALLOWED', 'DENIED')),
  errorCode   INTEGER,  -- gateway code when denied, provider's envelope code when forwarded
  consent     TEXT CHECK (consent IN ('ok', 'skipped', 'missing')),  -- NULL = not reached
  durationMs  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS exchange_log_by_request ON exchange_log (requestId, id);
`;

const TRANSFER = 'CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER';
const IDPOOR = 'CAMBODIA/GOV/MOP/IDPOOR';

export const SEED_MEMBERS = [
  { client: TRANSFER, name: 'MoI residence transfer service (Lumnov)' },
  { client: IDPOOR, name: 'Ministry of Planning IDPoor' },
];

export const SEED_RULES = [
  { client: TRANSFER, provider: 'MOI/GDI', method: 'GET', pathPattern: '/persons/*' },
  { client: TRANSFER, provider: 'MOI/GDI', method: 'POST', pathPattern: '/persons/verify' },
  { client: TRANSFER, provider: 'MOI/GDI', method: 'POST', pathPattern: '/residence/*' },
  { client: TRANSFER, provider: 'MOI/GDI', method: 'GET', pathPattern: '/gazetteer' },
  { client: IDPOOR, provider: 'MOI/GDI', method: 'GET', pathPattern: '/persons/*/household' },
];

// Members and rules are configuration: rewritten from the seed on every start. The log is kept.
export function openDb(file = ':memory:') {
  const db = new Database(file);
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  db.transaction(() => {
    db.exec('DELETE FROM access_rules; DELETE FROM members;');
    const member = db.prepare('INSERT INTO members (client, name) VALUES (@client, @name)');
    const rule = db.prepare(
      'INSERT INTO access_rules (client, provider, method, pathPattern) VALUES (@client, @provider, @method, @pathPattern)',
    );
    SEED_MEMBERS.forEach((m) => member.run(m));
    SEED_RULES.forEach((r) => rule.run(r));
  })();
  return db;
}
