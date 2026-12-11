import { createApp } from '../src/app.js';
import { loadDataset, openDb, readPlaceholder } from '../src/db.js';

// People from mocks/adapter/placeholder.json that the tests rely on.
export const ID = {
  SOPHEA: '010682723', // CHILD in HH-000001 (Prey Veng): the demo citizen
  VUTHY: '010682101', // HEAD of HH-000001
  SREYMOM: '010682102', // SPOUSE in HH-000001
  HENG: '010680001', // DECEASED, no active household, no ID card
  RATHA: '020451301', // HEAD of HH-000002 (Phnom Penh)
  CHANTHOU: '020451302', // SPOUSE in HH-000002, EXPIRED ID card
  PISETH: '030927455', // HEAD of HH-000003, lives alone
  UNKNOWN: '999999999',
};

// Fresh in-memory registry with the placeholder data, per test.
export function setup() {
  const db = openDb(':memory:');
  loadDataset(db, readPlaceholder());
  const app = createApp(db, { logRequests: false });
  return { db, app };
}

export function snapshot(db) {
  return {
    households: db.prepare('SELECT * FROM households ORDER BY householdId').all(),
    members: db.prepare('SELECT * FROM household_members ORDER BY id').all(),
  };
}
