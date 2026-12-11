
import express from 'express';
import { importDataset, resetToBaseline, saveBaseline } from './db.js';
import { ApiError, errorHandler, notFound, requestLogger, send } from './http.js';
import { activeMembers, activeMembership, findHousehold, findLivingPerson, findPerson, householdView, latestIdCard } from './registry.js';
import { moveIn, moveOut } from './residence.js';

const VERIFY_FIELDS = ['firstNameKh', 'lastNameKh', 'firstNameEn', 'lastNameEn', 'gender', 'dob'];
const UPPERCASE_FIELDS = new Set(['firstNameEn', 'lastNameEn', 'gender']);

export function createApp(db, { logRequests = true } = {}) {
  const app = express();
  if (logRequests) app.use(requestLogger);
  app.use(express.json({ limit: '50mb' })); // organizer datasets arrive through /admin/import

  app.get('/health', (_req, res) => {
    res.json({ error: 0, message: 'ok', data: { service: 'gdi-hub' } });
  });

  app.get('/persons/:idNumber', (req, res) => {
    send(res, findPerson(db, req.params.idNumber));
  });

  // Score = matching fields ÷ compared fields. Only fields present in the body are compared.
  app.post('/persons/verify', (req, res) => {
    const body = req.body ?? {};
    const person = findLivingPerson(db, body.idNumber);
    const compared = VERIFY_FIELDS.filter((f) => body[f] != null && body[f] !== '');
    if (compared.length === 0) throw new ApiError(422, `Give at least one of: ${VERIFY_FIELDS.join(', ')}`);

    const incorrectFields = compared.filter((f) => normalize(f, body[f]) !== normalize(f, person[f]));
    const score = Math.round(((compared.length - incorrectFields.length) / compared.length) * 100) / 100;
    send(res, { idNumber: person.idNumber, score, incorrectFields });
  });

  app.get('/persons/:idNumber/id-card', (req, res) => {
    const person = findPerson(db, req.params.idNumber);
    const card = latestIdCard(db, person.idNumber);
    if (!card) throw new ApiError(400, `No ID card on record for ${person.idNumber}`);
    send(res, card);
  });

  app.get('/persons/:idNumber/household', (req, res) => {
    const person = findPerson(db, req.params.idNumber);
    const membership = activeMembership(db, person.idNumber);
    if (!membership) throw new ApiError(400, `${person.idNumber} has no active household`);
    const household = findHousehold(db, membership.householdId);
    const members = activeMembers(db, household.householdId).map(({ id, ...member }) => member);
    send(res, {
      ...householdView(household),
      relationshipToHead: membership.relationshipToHead,
      fromDate: membership.fromDate,
      members,
    });
  });

  app.post('/residence/move-out', (req, res) => {
    send(res, moveOut(db, req.body ?? {}));
  });

  app.post('/residence/move-in', (req, res) => {
    send(res, moveIn(db, req.body ?? {}));
  });

  app.get('/gazetteer', (req, res) => {
    const { parent } = req.query;
    if (parent === undefined || parent === '') {
      return send(res, db.prepare("SELECT * FROM gazetteer WHERE level = 'PROVINCE' ORDER BY code").all());
    }
    if (typeof parent !== 'string') throw new ApiError(422, 'parent must be a single code');
    if (!db.prepare('SELECT 1 FROM gazetteer WHERE code = ?').get(parent)) {
      throw new ApiError(400, `Gazetteer code ${parent} not found`);
    }
    send(res, db.prepare('SELECT * FROM gazetteer WHERE parentCode = ? ORDER BY code').all(parent));
  });

  // Demo only: undo every change by reloading the last imported dataset (placeholder if none).
  app.post('/admin/reset', (_req, res) => {
    const result = resetToBaseline(db);
    send(res, result, result.source === 'placeholder' ? 'Placeholder data reloaded' : 'Last imported data reloaded');
  });

  // Used by mocks/adapter: replace everything with a dataset already mapped to our field names.
  // Rows the schema rejects are skipped and listed, not fatal.
  app.post('/admin/import', (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new ApiError(422, 'Body must be an object of tables: { "persons": [...], ... }');
    }
    const result = importDataset(db, data);
    saveBaseline(db, data);
    send(res, result, 'Import finished');
  });

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

function normalize(field, value) {
  const text = String(value).trim().normalize('NFC');
  return UPPERCASE_FIELDS.has(field) ? text.toUpperCase() : text;
}
