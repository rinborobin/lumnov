import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PLACEHOLDER_FILE = path.resolve(here, '../../adapter/placeholder.json');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS gazetteer (
  code        TEXT PRIMARY KEY,
  level       TEXT NOT NULL CHECK (level IN ('PROVINCE', 'DISTRICT', 'COMMUNE', 'VILLAGE')),
  nameKh      TEXT NOT NULL,
  nameEn      TEXT NOT NULL,
  parentCode  TEXT
);

CREATE TABLE IF NOT EXISTS persons (
  idNumber          TEXT PRIMARY KEY,
  kidc              TEXT,
  firstNameKh       TEXT NOT NULL,
  lastNameKh        TEXT NOT NULL,
  firstNameEn       TEXT NOT NULL,
  lastNameEn        TEXT NOT NULL,
  gender            TEXT NOT NULL CHECK (gender IN ('M', 'F')),
  dob               TEXT NOT NULL,
  birthVillageCode  TEXT,
  maritalStatus     TEXT CHECK (maritalStatus IN ('SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED')),
  status            TEXT NOT NULL DEFAULT 'ALIVE' CHECK (status IN ('ALIVE', 'DECEASED'))
);

CREATE TABLE IF NOT EXISTS id_cards (
  idNumber     TEXT NOT NULL REFERENCES persons (idNumber),
  issuedDate   TEXT NOT NULL,
  expiredDate  TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED', 'LOST'))
);

CREATE TABLE IF NOT EXISTS civil_records (
  recordNo        TEXT PRIMARY KEY,
  type            TEXT NOT NULL CHECK (type IN ('BIRTH', 'MARRIAGE', 'DEATH')),
  personIdNumber  TEXT NOT NULL,
  spouseIdNumber  TEXT,
  eventDate       TEXT NOT NULL,
  villageCode     TEXT
);

CREATE TABLE IF NOT EXISTS households (
  householdId      TEXT PRIMARY KEY,
  residenceBookNo  TEXT,
  villageCode      TEXT NOT NULL,
  houseNo          TEXT,
  street           TEXT,
  tenure           TEXT CHECK (tenure IN ('OWNER', 'RENTER')),
  status           TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CLOSED')),
  generated        INTEGER NOT NULL DEFAULT 0  -- 1 = made up by the adapter from person addresses
);

CREATE TABLE IF NOT EXISTS household_members (
  id                  INTEGER PRIMARY KEY,
  householdId         TEXT NOT NULL REFERENCES households (householdId),
  idNumber            TEXT NOT NULL REFERENCES persons (idNumber),
  relationshipToHead  TEXT NOT NULL CHECK (relationshipToHead IN ('HEAD', 'SPOUSE', 'CHILD', 'RELATIVE', 'OTHER')),
  fromDate            TEXT NOT NULL,
  toDate              TEXT  -- NULL = active
);

-- Backstop for rule 1: at most one active membership per person.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_residence ON household_members (idNumber) WHERE toDate IS NULL;
CREATE INDEX IF NOT EXISTS members_by_household ON household_members (householdId, toDate);
CREATE INDEX IF NOT EXISTS id_cards_by_person ON id_cards (idNumber);

CREATE TABLE IF NOT EXISTS baseline (
  id    INTEGER PRIMARY KEY CHECK (id = 1),
  data  TEXT NOT NULL  -- JSON of the last /admin/import
);

CREATE TABLE IF NOT EXISTS processed_requests (
  requestId  TEXT PRIMARY KEY,
  action     TEXT NOT NULL,
  result     TEXT NOT NULL  -- JSON
);
`;

// Data tables in load order (parents first) with the columns a dataset may fill.
// To extend the schema: add the column to SCHEMA and to this list.
const TABLES = {
  gazetteer: ['code', 'level', 'nameKh', 'nameEn', 'parentCode'],
  persons: [
    'idNumber', 'kidc', 'firstNameKh', 'lastNameKh', 'firstNameEn', 'lastNameEn',
    'gender', 'dob', 'birthVillageCode', 'maritalStatus', 'status',
  ],
  id_cards: ['idNumber', 'issuedDate', 'expiredDate', 'status'],
  civil_records: ['recordNo', 'type', 'personIdNumber', 'spouseIdNumber', 'eventDate', 'villageCode'],
  households: ['householdId', 'residenceBookNo', 'villageCode', 'houseNo', 'street', 'tenure', 'status', 'generated'],
  household_members: ['householdId', 'idNumber', 'relationshipToHead', 'fromDate', 'toDate'],
};

export function openDb(file = ':memory:') {
  const db = new Database(file);
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

export function readPlaceholder() {
  return JSON.parse(fs.readFileSync(PLACEHOLDER_FILE, 'utf8'));
}

// The last imported dataset is what /admin/reset goes back to, so a demo reset never wipes
// organizer data. Without an import, reset loads the placeholder.
export function saveBaseline(db, data) {
  db.prepare('INSERT INTO baseline (id, data) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data').run(
    JSON.stringify(data),
  );
}

export function resetToBaseline(db) {
  const row = db.prepare('SELECT data FROM baseline WHERE id = 1').get();
  if (row) return { source: 'last import', loaded: importDataset(db, JSON.parse(row.data)).imported };
  return { source: 'placeholder', loaded: loadDataset(db, readPlaceholder()) };
}

// Replace everything with a dataset shaped { tableName: [rows] }, in one transaction.
// Columns missing from a row get the schema default. Throws on the first bad row.
// Returns rows loaded per table.
export function loadDataset(db, data) {
  return replaceData(db, data, (err) => {
    throw err;
  }).imported;
}

// Same, but a row the schema rejects (missing value, bad enum, unknown parent row) is skipped
// and reported instead of failing the whole import. Used for organizer data.
export function importDataset(db, data) {
  return replaceData(db, data, (err, table, index) => ({ table, index, reason: err.message }));
}

function replaceData(db, data, onBadRow) {
  const imported = {};
  const skipped = [];
  db.transaction(() => {
    db.exec('DELETE FROM processed_requests');
    for (const table of Object.keys(TABLES).reverse()) db.exec(`DELETE FROM ${table}`);

    for (const [table, columns] of Object.entries(TABLES)) {
      imported[table] = 0;
      (data[table] ?? []).forEach((row, index) => {
        try {
          insertRow(db, table, columns, row);
          imported[table] += 1;
        } catch (err) {
          skipped.push(onBadRow(err, table, index));
        }
      });
    }
  })();
  return { imported, skipped };
}

function insertRow(db, table, columns, row) {
  const present = columns.filter((c) => row[c] !== undefined);
  const values = present.map((c) => (typeof row[c] === 'boolean' ? Number(row[c]) : row[c]));
  const sql = `INSERT INTO ${table} (${present.join(', ')}) VALUES (${present.map(() => '?').join(', ')})`;
  db.prepare(sql).run(values);
}
