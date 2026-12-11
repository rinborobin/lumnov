import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_CITIZENS } from '../src/demo.js';
import { setupStack } from './helpers.js';

const [SOPHEA, VUTHY, PISETH, CHANTHOU, SOPHIA_TYPO] = DEMO_CITIZENS;
const SREYMOM = '010682102';
const OFFICER_PP = 'OFF-120401'; // Phsar Depou Ti Muoy, Phnom Penh
const OFFICER_TONLE_BASAK = 'OFF-120101';
const OFFICER_PREY_VENG = 'OFF-141001';
const TO_PHSAR_DEPOU = { villageCode: '12040102', houseNo: '88', street: 'St. 289', tenure: 'RENTER' };

let s;
beforeEach(async () => {
  s = await setupStack();
});
afterEach(async () => {
  await s.close();
});

const start = (citizen, consent = true) =>
  request(s.app).post('/applications').send({ idNumber: citizen.idNumber, kyc: citizen, consent });
const submit = (id, body) => request(s.app).post(`/applications/${id}/submit`).send(body);
const approve = (id, officerId = OFFICER_PP) => request(s.app).post(`/applications/${id}/approve`).send({ officerId });
const activeHousehold = (idNumber) =>
  s.gdiDb.prepare('SELECT * FROM household_members WHERE idNumber = ? AND toDate IS NULL').get(idNumber);

// Start, submit, approve: returns the final application.
async function moveThrough(citizen, destination, officerId, extra = {}) {
  const { body } = await start(citizen);
  await submit(body.data.id, { ...destination, ...extra });
  return (await approve(body.data.id, officerId)).body.data;
}

describe('happy path', () => {
  it('moves Sophea from Prey Veng to Phnom Penh, every registry call through CamDX with consent', async () => {
    const started = await start(SOPHEA);
    expect(started.status).toBe(200);
    expect(started.body.data).toMatchObject({
      id: 'MV-0001',
      status: 'DRAFT',
      consent: { active: true },
      identity: { score: 1, incorrectFields: [] },
      origin: { householdId: 'HH-000001', relationshipToHead: 'CHILD', address: { province: { nameEn: 'Prey Veng' } } },
    });

    const submitted = await submit('MV-0001', TO_PHSAR_DEPOU);
    expect(submitted.body.data).toMatchObject({
      status: 'SUBMITTED',
      destinationCommune: '120401',
      destination: { address: { village: { nameEn: 'Phum 2' }, commune: { nameEn: 'Phsar Depou Ti Muoy' } } },
    });

    const inbox = await request(s.app).get('/applications?commune=120401');
    expect(inbox.body.data.map((a) => a.id)).toEqual(['MV-0001']);

    const done = (await approve('MV-0001')).body.data;
    expect(done).toMatchObject({
      status: 'COMPLETED',
      consent: { active: false },
      moveOut: { householdId: 'HH-000001', householdStatus: 'ACTIVE' },
      moveIn: { householdCreated: true, villageCode: '12040102' },
      warnings: [],
    });
    expect(activeHousehold(SOPHEA.idNumber).householdId).toBe(done.moveIn.householdId);
    expect(done.events.map((e) => e.type)).toEqual([
      'CONSENT_GIVEN', 'IDENTITY_VERIFIED', 'RESIDENCE_LOADED', 'SUBMITTED',
      'APPROVED', 'MOVED_OUT', 'MOVED_IN', 'BOOKS_QUEUED', 'COMPLETED', 'CONSENT_CLOSED',
    ]);

    const log = (await request(s.app).get('/applications/MV-0001/exchange-log')).body.data;
    expect(log.every((row) => row.result === 'ALLOWED' && row.consent === 'ok')).toBe(true);
    expect(log.map((row) => `${row.method} ${row.path}`)).toEqual(
      expect.arrayContaining([
        'POST /persons/verify',
        'GET /persons/010682723/household',
        'POST /residence/move-out',
        'POST /residence/move-in',
      ]),
    );
  });
});

describe('starting an application', () => {
  it('consent is required', async () => {
    const res = await start(SOPHEA, false);
    expect(res.status).toBe(422);
    expect((await request(s.app).get(`/applications?idNumber=${SOPHEA.idNumber}`)).body.data).toEqual([]);
  });

  it('sign-in details that do not match the registry stop it at the identity check', async () => {
    const res = await start(SOPHIA_TYPO);
    expect(res.body.data).toMatchObject({
      status: 'REJECTED',
      identity: { incorrectFields: ['firstNameEn'] },
      consent: { active: false },
      reason: expect.stringMatching(/firstNameEn/),
    });
  });

  it('one open application per person → 409', async () => {
    await start(SOPHEA);
    expect((await start(SOPHEA)).status).toBe(409);
  });
});

describe('submitting', () => {
  it('a household head must name the next head; that person becomes HEAD in GDI', async () => {
    const { body } = await start(VUTHY);
    expect(body.data.origin.relationshipToHead).toBe('HEAD');

    expect((await submit(body.data.id, TO_PHSAR_DEPOU)).status).toBe(422);
    expect((await submit(body.data.id, { ...TO_PHSAR_DEPOU, newHeadIdNumber: '020451301' })).status).toBe(422); // not in his household
    expect((await submit(body.data.id, { ...TO_PHSAR_DEPOU, newHeadIdNumber: SREYMOM })).status).toBe(200);

    const done = (await approve(body.data.id)).body.data;
    expect(done.status).toBe('COMPLETED');
    expect(activeHousehold(SREYMOM)).toMatchObject({ householdId: 'HH-000001', relationshipToHead: 'HEAD' });
  });

  it('a village that is not in the gazetteer → 422', async () => {
    const { body } = await start(SOPHEA);
    expect((await submit(body.data.id, { ...TO_PHSAR_DEPOU, villageCode: '12049999' })).status).toBe(422);
  });
});

describe('officer decisions', () => {
  it('only an officer of the destination commune can decide → else 403', async () => {
    const { body } = await start(SOPHEA);
    await submit(body.data.id, TO_PHSAR_DEPOU);
    expect((await approve(body.data.id, OFFICER_PREY_VENG)).status).toBe(403);
    expect((await approve(body.data.id, 'OFF-NOBODY')).status).toBe(403);
  });

  it('reject needs a reason, then closes the application and its consent', async () => {
    const { body } = await start(SOPHEA);
    await submit(body.data.id, TO_PHSAR_DEPOU);
    const reject = (reason) => request(s.app).post(`/applications/${body.data.id}/reject`).send({ officerId: OFFICER_PP, reason });
    expect((await reject('')).status).toBe(422);
    expect((await reject('House number does not exist')).body.data).toMatchObject({ status: 'REJECTED', decidedBy: 'Chea Sokunthea' });
    expect((await request(s.app).get(`/consents/${body.data.id}`)).body.data).toEqual({ requestId: body.data.id, active: false });
    expect(activeHousehold(SOPHEA.idNumber).householdId).toBe('HH-000001'); // registry untouched
  });

  it('the citizen can withdraw before the decision', async () => {
    const { body } = await start(SOPHEA);
    const res = await request(s.app).post(`/applications/${body.data.id}/cancel`);
    expect(res.body.data).toMatchObject({ status: 'CANCELLED', consent: { active: false } });
  });

  it('lone household head: old household closes', async () => {
    const done = await moveThrough(PISETH, TO_PHSAR_DEPOU, OFFICER_PP);
    expect(done.moveOut.householdStatus).toBe('CLOSED');
  });

  it('expired ID card: the move completes with one warning', async () => {
    const toTonleBasak = { villageCode: '12010102', houseNo: '3', tenure: 'OWNER' };
    const done = await moveThrough(CHANTHOU, toTonleBasak, OFFICER_TONLE_BASAK);
    expect(done.status).toBe('COMPLETED');
    expect(done.warnings).toEqual([{ code: 'ID_CARD_EXPIRED', message: expect.any(String) }]);
  });
});

describe('residence books: paper follows the registry', () => {
  const books = (app) => Object.fromEntries(app.books.map((b) => [b.kind, b]));
  const tasks = (commune) => request(s.app).get(`/book-tasks?commune=${commune}`);
  const printed = (id, officerId) => request(s.app).post(`/book-tasks/${id}/printed`).send({ officerId });
  const done = (id, officerId) => request(s.app).post(`/book-tasks/${id}/done`).send({ officerId });

  it('a completed move queues a new book at the new commune and an update at the old one', async () => {
    const app = await moveThrough(SOPHEA, TO_PHSAR_DEPOU, OFFICER_PP);
    expect(books(app)).toMatchObject({
      ISSUE_NEW: { commune: '120401', residenceBookNo: 'RB-1204-004568', status: 'OPEN', householdId: app.moveIn.householdId },
      REMOVE_MEMBER: { commune: '141001', residenceBookNo: 'RB-1410-000123', status: 'OPEN', householdId: 'HH-000001' },
    });
    expect(app.timeline).toMatchObject({ submitted: expect.any(String), approved: expect.any(String), registered: expect.any(String), bookReady: null });
  });

  it('new commune: printed → ready to collect → collected; the citizen sees each step', async () => {
    const app = await moveThrough(SOPHEA, TO_PHSAR_DEPOU, OFFICER_PP);
    const book = books(app).ISSUE_NEW;

    expect((await done(book.id, OFFICER_PP)).status).toBe(422); // not printed yet
    expect((await printed(book.id, OFFICER_PREY_VENG)).status).toBe(403); // not their office
    expect((await printed(book.id, OFFICER_PP)).body.data.status).toBe('READY');
    let mine = (await request(s.app).get(`/applications/${app.id}`)).body.data;
    expect(books(mine).ISSUE_NEW.status).toBe('READY');
    expect(mine.timeline.bookReady).toEqual(expect.any(String));

    expect((await done(book.id, OFFICER_PP)).body.data).toMatchObject({ status: 'DONE', doneBy: 'Chea Sokunthea' });
    mine = (await request(s.app).get(`/applications/${app.id}`)).body.data;
    expect(mine.timeline.bookCollected).toEqual(expect.any(String));
    expect(mine.events.map((e) => e.type).slice(-2)).toEqual(['BOOK_PRINTED', 'BOOK_DONE']);
  });

  it('old commune: the family’s book is updated by hand when they visit, no printing', async () => {
    await moveThrough(SOPHEA, TO_PHSAR_DEPOU, OFFICER_PP);
    const [task] = (await tasks('141001')).body.data;
    expect(task).toMatchObject({ kind: 'REMOVE_MEMBER', citizen: { firstNameEn: 'SOPHEA' } });
    expect((await printed(task.id, OFFICER_PREY_VENG)).status).toBe(422);
    expect((await done(task.id, OFFICER_PREY_VENG)).body.data.status).toBe('DONE');
  });

  it('head moved out: the family’s book is reissued with the new head', async () => {
    const app = await moveThrough(VUTHY, TO_PHSAR_DEPOU, OFFICER_PP, { newHeadIdNumber: SREYMOM });
    expect(books(app).REISSUE_NEW_HEAD).toMatchObject({ commune: '141001', newHead: { idNumber: SREYMOM } });
  });

  it('last member moved out: the old book is cancelled', async () => {
    const app = await moveThrough(PISETH, TO_PHSAR_DEPOU, OFFICER_PP);
    expect(books(app).CANCEL_BOOK).toMatchObject({ commune: '120101', residenceBookNo: 'RB-1201-007890' });
  });

  it('GET /book-tasks needs a 6-digit commune', async () => {
    expect((await tasks('12')).status).toBe(422);
  });
});

describe('consent at the gateway', () => {
  it('once the application is closed, CamDX refuses registry access under its id (403)', async () => {
    const { body } = await start(SOPHEA);
    await request(s.app).post(`/applications/${body.data.id}/cancel`);

    const probe = await request(s.app).post('/demo/probe').send({ kind: 'closed-consent', applicationId: body.data.id });
    expect(probe.body.data.result).toMatchObject({ error: 403 });

    const deniedRows = s.gatewayDb.prepare("SELECT * FROM exchange_log WHERE result = 'DENIED'").all();
    expect(deniedRows).toMatchObject([{ requestId: body.data.id, errorCode: 403, consent: 'missing' }]);
  });

  it('an unknown client is refused (421)', async () => {
    const probe = await request(s.app).post('/demo/probe').send({ kind: 'unknown-client' });
    expect(probe.body.data.result).toMatchObject({ error: 421 });
  });

  it('GET /consents for an unknown id → 400', async () => {
    expect((await request(s.app).get('/consents/MV-9999')).status).toBe(400);
  });
});

describe('failure and retry', () => {
  it('a failure after move-out is retried without moving out twice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { body } = await start(SOPHEA);
    await submit(body.data.id, TO_PHSAR_DEPOU);

    // GDI cannot create households for a moment: move-in fails after move-out succeeded.
    s.gdiDb.exec("CREATE TRIGGER no_new_households BEFORE INSERT ON households BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    const failed = (await approve(body.data.id)).body.data;
    expect(failed).toMatchObject({ status: 'FAILED', error: { step: 'move-in' }, consent: { active: true } });
    expect(failed.moveOut).not.toBeNull();
    expect(activeHousehold(SOPHEA.idNumber)).toBeUndefined(); // between households for now

    s.gdiDb.exec('DROP TRIGGER no_new_households');
    const retried = (await request(s.app).post(`/applications/${body.data.id}/retry`).send({ officerId: OFFICER_PP })).body.data;
    expect(retried.status).toBe('COMPLETED');

    const rows = s.gdiDb.prepare('SELECT * FROM household_members WHERE idNumber = ? ORDER BY id').all(SOPHEA.idNumber);
    expect(rows).toHaveLength(2); // the old membership (ended) and the new one
    const moveOuts = s.gatewayDb.prepare("SELECT * FROM exchange_log WHERE path = '/residence/move-out'").all();
    expect(moveOuts).toHaveLength(1);
  });
});

describe('lookups and demo controls', () => {
  it('gazetteer for the address pickers needs an application id', async () => {
    expect((await request(s.app).get('/gazetteer')).status).toBe(422);
    const { body } = await start(SOPHEA);
    const provinces = await request(s.app).get(`/gazetteer?applicationId=${body.data.id}`);
    expect(provinces.body.data.map((g) => g.code)).toEqual(['12', '14']);
  });

  it('GET /exchange-log lists the latest crossings of all applications, newest first', async () => {
    await start(SOPHEA);
    await request(s.app).post('/demo/probe').send({ kind: 'unknown-client' });
    const rows = (await request(s.app).get('/exchange-log')).body.data;
    expect(rows[0]).toMatchObject({ result: 'DENIED', errorCode: 421 });
    expect(rows.some((r) => r.requestId === 'MV-0001' && r.result === 'ALLOWED')).toBe(true);
  });

  it('POST /demo/reset clears applications, the exchange log and the registry changes', async () => {
    await moveThrough(SOPHEA, TO_PHSAR_DEPOU, OFFICER_PP);
    expect((await request(s.app).post('/demo/reset')).status).toBe(200);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM applications').get().n).toBe(0);
    expect(s.gatewayDb.prepare('SELECT COUNT(*) AS n FROM exchange_log').get().n).toBe(0);
    expect(activeHousehold(SOPHEA.idNumber).householdId).toBe('HH-000001');
  });
});
