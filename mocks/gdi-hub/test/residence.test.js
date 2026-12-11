import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ID, setup, snapshot } from './helpers.js';

let app;
let db;
beforeEach(() => {
  ({ app, db } = setup());
});

const moveOut = (body) => request(app).post('/residence/move-out').send(body);
const moveIn = (body) => request(app).post('/residence/move-in').send(body);

const activeMemberships = (idNumber) =>
  db.prepare('SELECT * FROM household_members WHERE idNumber = ? AND toDate IS NULL').all(idNumber);

const sopheaOut = { requestId: 'MV-0001-OUT', idNumber: ID.SOPHEA, fromHouseholdId: 'HH-000001', date: '2026-12-01' };
const sopheaIn = {
  requestId: 'MV-0001-IN',
  idNumber: ID.SOPHEA,
  villageCode: '12040102',
  houseNo: '88',
  street: 'St. 289',
  tenure: 'RENTER',
  date: '2026-12-01',
};

describe('moving residence', () => {
  it('moves Sophea out of Prey Veng and into a new household in Phnom Penh', async () => {
    const out = await moveOut(sopheaOut);
    expect(out.status).toBe(200);
    expect(out.body.data).toEqual({
      requestId: 'MV-0001-OUT',
      idNumber: ID.SOPHEA,
      householdId: 'HH-000001',
      toDate: '2026-12-01',
      newHeadIdNumber: null,
      householdStatus: 'ACTIVE',
      warnings: [],
    });

    const inn = await moveIn(sopheaIn);
    expect(inn.status).toBe(200);
    expect(inn.body.data).toMatchObject({
      requestId: 'MV-0001-IN',
      idNumber: ID.SOPHEA,
      householdCreated: true,
      villageCode: '12040102',
      relationshipToHead: 'HEAD',
      fromDate: '2026-12-01',
      warnings: [],
    });

    const household = await request(app).get(`/persons/${ID.SOPHEA}/household`);
    expect(household.body.data).toMatchObject({
      householdId: inn.body.data.householdId,
      villageCode: '12040102',
      houseNo: '88',
      street: 'St. 289',
      tenure: 'RENTER',
      status: 'ACTIVE',
      relationshipToHead: 'HEAD',
    });
  });

  it('a new household gets a residence book number from the registry; joining keeps the household’s book', async () => {
    await moveOut(sopheaOut);
    const created = await moveIn(sopheaIn);
    expect(created.body.data.residenceBookNo).toBe('RB-1204-004568'); // after Tuol Kouk's RB-1204-004567
    const stored = db.prepare('SELECT residenceBookNo FROM households WHERE householdId = ?').get(created.body.data.householdId);
    expect(stored.residenceBookNo).toBe('RB-1204-004568');

    await moveOut({ requestId: 'R1', idNumber: ID.PISETH, fromHouseholdId: 'HH-000003', date: '2026-12-01' });
    const joined = await moveIn({ requestId: 'R2', idNumber: ID.PISETH, householdId: 'HH-000002', date: '2026-12-02' });
    expect(joined.body.data.residenceBookNo).toBe('RB-1204-004567');
  });

  it('joins an existing household when householdId is given', async () => {
    await moveOut({ requestId: 'R1', idNumber: ID.PISETH, fromHouseholdId: 'HH-000003', date: '2026-12-01' });
    const res = await moveIn({
      requestId: 'R2',
      idNumber: ID.PISETH,
      householdId: 'HH-000002',
      relationshipToHead: 'RELATIVE',
      date: '2026-12-02',
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      householdId: 'HH-000002',
      householdCreated: false,
      villageCode: '12040101',
      relationshipToHead: 'RELATIVE',
    });
  });

  it('joining without relationshipToHead records OTHER', async () => {
    await moveOut({ requestId: 'R1', idNumber: ID.PISETH, fromHouseholdId: 'HH-000003', date: '2026-12-01' });
    const res = await moveIn({ requestId: 'R2', idNumber: ID.PISETH, householdId: 'HH-000002', date: '2026-12-02' });
    expect(res.body.data.relationshipToHead).toBe('OTHER');
  });

  it.each([
    ['missing requestId', moveOut, { ...sopheaOut, requestId: undefined }],
    ['short idNumber', moveOut, { ...sopheaOut, idNumber: '12345' }],
    ['impossible date', moveOut, { ...sopheaOut, date: '2026-02-30' }],
    ['missing fromHouseholdId', moveOut, { ...sopheaOut, fromHouseholdId: undefined }],
    ['village not in gazetteer', moveIn, { ...sopheaIn, villageCode: '12049999' }],
    ['commune code instead of village', moveIn, { ...sopheaIn, villageCode: '120401' }],
    ['unknown tenure', moveIn, { ...sopheaIn, tenure: 'LEASE' }],
    ['joining as HEAD', moveIn, { requestId: 'X', idNumber: ID.SOPHEA, householdId: 'HH-000002', relationshipToHead: 'HEAD', date: '2026-12-01' }],
  ])('invalid body (%s) → 422', async (_name, call, body) => {
    const res = await call(body);
    expect(res.status).toBe(422);
    expect(res.body.error).toBe(422);
  });

  it('moving out of a household the person is not in → 400', async () => {
    const res = await moveOut({ ...sopheaOut, fromHouseholdId: 'HH-000002' });
    expect(res.status).toBe(400);
  });
});

describe('Rule 1: one active residence per person', () => {
  it('move-in → 409 while the person still has an active household', async () => {
    const res = await moveIn(sopheaIn);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe(409);
    expect(activeMemberships(ID.SOPHEA).map((m) => m.householdId)).toEqual(['HH-000001']);
  });

  it('a second move-in with a new requestId → 409 (double registration blocked)', async () => {
    await moveOut(sopheaOut);
    await moveIn(sopheaIn);
    const again = await moveIn({ ...sopheaIn, requestId: 'MV-0002-IN', villageCode: '12010102' });
    expect(again.status).toBe(409);
    expect(activeMemberships(ID.SOPHEA)).toHaveLength(1);
  });
});

describe('Rule 2: unknown person → 400, deceased → 423', () => {
  it('unknown person → 400 on move-out and move-in', async () => {
    expect((await moveOut({ ...sopheaOut, idNumber: ID.UNKNOWN })).status).toBe(400);
    expect((await moveIn({ ...sopheaIn, idNumber: ID.UNKNOWN })).status).toBe(400);
  });

  it('deceased person → 423 on move-out and move-in', async () => {
    const out = await moveOut({ ...sopheaOut, idNumber: ID.HENG });
    expect(out.status).toBe(423);
    const inn = await moveIn({ ...sopheaIn, idNumber: ID.HENG });
    expect(inn.status).toBe(423);
    expect(inn.body.error).toBe(423);
    expect(activeMemberships(ID.HENG)).toHaveLength(0);
  });
});

describe('Rule 3: ID card EXPIRED or LOST → warnings, not blocked', () => {
  it('EXPIRED card: move-out succeeds with an ID_CARD_EXPIRED warning', async () => {
    const res = await moveOut({ requestId: 'R1', idNumber: ID.CHANTHOU, fromHouseholdId: 'HH-000002', date: '2026-12-01' });
    expect(res.status).toBe(200);
    expect(res.body.data.warnings).toEqual([{ code: 'ID_CARD_EXPIRED', message: expect.any(String) }]);
  });

  it('LOST card: move-in succeeds with an ID_CARD_LOST warning', async () => {
    db.prepare("UPDATE id_cards SET status = 'LOST' WHERE idNumber = ?").run(ID.SOPHEA);
    await moveOut(sopheaOut);
    const res = await moveIn(sopheaIn);
    expect(res.status).toBe(200);
    expect(res.body.data.warnings).toEqual([{ code: 'ID_CARD_LOST', message: expect.any(String) }]);
  });
});

describe('Rule 4: household head moving out while others remain', () => {
  const vuthyOut = { requestId: 'R1', idNumber: ID.VUTHY, fromHouseholdId: 'HH-000001', date: '2026-12-01' };

  it('without newHeadIdNumber → 422 and nothing changes', async () => {
    const before = snapshot(db);
    const res = await moveOut(vuthyOut);
    expect(res.status).toBe(422);
    expect(snapshot(db)).toEqual(before);
  });

  it('newHeadIdNumber who is not another active member → 422', async () => {
    expect((await moveOut({ ...vuthyOut, newHeadIdNumber: ID.RATHA })).status).toBe(422);
    expect((await moveOut({ ...vuthyOut, newHeadIdNumber: ID.VUTHY })).status).toBe(422);
  });

  it('with newHeadIdNumber → that member becomes HEAD from the move date', async () => {
    const res = await moveOut({ ...vuthyOut, newHeadIdNumber: ID.SREYMOM });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ newHeadIdNumber: ID.SREYMOM, householdStatus: 'ACTIVE' });

    const [current] = activeMemberships(ID.SREYMOM);
    expect(current).toMatchObject({ householdId: 'HH-000001', relationshipToHead: 'HEAD', fromDate: '2026-12-01' });
    const ended = db
      .prepare("SELECT * FROM household_members WHERE idNumber = ? AND relationshipToHead = 'SPOUSE'")
      .get(ID.SREYMOM);
    expect(ended.toDate).toBe('2026-12-01');
  });
});

describe('Rule 5: last member leaving closes the household', () => {
  it('head who lives alone moves out → household CLOSED', async () => {
    const res = await moveOut({ requestId: 'R1', idNumber: ID.PISETH, fromHouseholdId: 'HH-000003', date: '2026-12-01' });
    expect(res.status).toBe(200);
    expect(res.body.data.householdStatus).toBe('CLOSED');
    const household = db.prepare('SELECT status FROM households WHERE householdId = ?').get('HH-000003');
    expect(household.status).toBe('CLOSED');
  });

  it('nobody can join a CLOSED household → 422', async () => {
    await moveOut({ requestId: 'R1', idNumber: ID.PISETH, fromHouseholdId: 'HH-000003', date: '2026-12-01' });
    await moveOut(sopheaOut);
    const res = await moveIn({ requestId: 'R2', idNumber: ID.SOPHEA, householdId: 'HH-000003', date: '2026-12-02' });
    expect(res.status).toBe(422);
  });
});

describe('Rule 6: history is never deleted', () => {
  it('move-out sets toDate and keeps the membership row', async () => {
    const before = db.prepare('SELECT COUNT(*) AS n FROM household_members').get().n;
    await moveOut(sopheaOut);
    await moveIn(sopheaIn);

    const rows = db.prepare('SELECT * FROM household_members WHERE idNumber = ? ORDER BY id').all(ID.SOPHEA);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ householdId: 'HH-000001', fromDate: '1999-06-15', toDate: '2026-12-01' });
    expect(rows[1]).toMatchObject({ fromDate: '2026-12-01', toDate: null });
    expect(db.prepare('SELECT COUNT(*) AS n FROM household_members').get().n).toBe(before + 1);
  });
});

describe('Rule 7: idempotent by requestId', () => {
  it('repeating a move-out returns the stored result and changes nothing', async () => {
    const first = await moveOut(sopheaOut);
    const before = snapshot(db);
    const second = await moveOut(sopheaOut);
    expect(second.status).toBe(200);
    expect(second.body.data).toEqual(first.body.data);
    expect(snapshot(db)).toEqual(before);
  });

  it('repeating a move-in returns the stored result instead of 409', async () => {
    await moveOut(sopheaOut);
    const first = await moveIn(sopheaIn);
    const before = snapshot(db);
    const second = await moveIn(sopheaIn);
    expect(second.status).toBe(200);
    expect(second.body.data).toEqual(first.body.data);
    expect(snapshot(db)).toEqual(before);
  });

  it('reusing a requestId for a different action → 422', async () => {
    await moveOut(sopheaOut);
    const res = await moveIn({ ...sopheaIn, requestId: sopheaOut.requestId });
    expect(res.status).toBe(422);
  });
});

describe('Rule 8: each move runs in a single transaction', () => {
  // Make the last write of the transaction (recording the requestId) fail,
  // then check that the writes before it were rolled back.
  const failLastWrite = () =>
    db.exec("CREATE TRIGGER fail_last_write BEFORE INSERT ON processed_requests BEGIN SELECT RAISE(ABORT, 'simulated failure'); END");

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('move-out: a failure leaves memberships and households unchanged', async () => {
    failLastWrite();
    const before = snapshot(db);
    const res = await moveOut({
      requestId: 'R1',
      idNumber: ID.VUTHY,
      fromHouseholdId: 'HH-000001',
      date: '2026-12-01',
      newHeadIdNumber: ID.SREYMOM,
    });
    expect(res.status).toBe(500);
    expect(snapshot(db)).toEqual(before);
  });

  it('move-in: a failure creates no household and no membership', async () => {
    await moveOut({ requestId: 'R1', idNumber: ID.PISETH, fromHouseholdId: 'HH-000003', date: '2026-12-01' });
    failLastWrite();
    const before = snapshot(db);
    const res = await moveIn({ ...sopheaIn, requestId: 'R2', idNumber: ID.PISETH });
    expect(res.status).toBe(500);
    expect(snapshot(db)).toEqual(before);
  });
});
