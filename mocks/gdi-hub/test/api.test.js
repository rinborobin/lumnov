import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ID, setup } from './helpers.js';

let app;
let db;
beforeEach(() => {
  ({ app, db } = setup());
});

describe('GET /health', () => {
  it('reports the service name', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ error: 0, message: 'ok', data: { service: 'gdi-hub' } });
  });
});

describe('GET /persons/:idNumber', () => {
  it('returns the person in the standard envelope', async () => {
    const res = await request(app).get(`/persons/${ID.SOPHEA}`);
    expect(res.status).toBe(200);
    expect(res.body.error).toBe(0);
    expect(res.body.message).toBe('Success');
    expect(res.body.data).toMatchObject({
      idNumber: ID.SOPHEA,
      firstNameKh: 'សុភា',
      lastNameKh: 'ចាន់',
      firstNameEn: 'SOPHEA',
      lastNameEn: 'CHAN',
      gender: 'F',
      dob: '1999-06-15',
      status: 'ALIVE',
    });
  });

  it('unknown person → 400', async () => {
    const res = await request(app).get(`/persons/${ID.UNKNOWN}`);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 400, message: expect.any(String), data: null });
  });

  it('malformed idNumber → 422', async () => {
    const res = await request(app).get('/persons/12345');
    expect(res.status).toBe(422);
    expect(res.body.error).toBe(422);
  });

  it('still returns a deceased person, with status DECEASED', async () => {
    const res = await request(app).get(`/persons/${ID.HENG}`);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('DECEASED');
  });
});

describe('POST /persons/verify', () => {
  it('scores the compared fields and lists the wrong ones', async () => {
    const res = await request(app)
      .post('/persons/verify')
      .send({ idNumber: ID.SOPHEA, firstNameEn: 'SOPHIA', lastNameEn: 'chan', dob: '1999-06-15' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ idNumber: ID.SOPHEA, score: 0.67, incorrectFields: ['firstNameEn'] });
  });

  it('full match on Khmer names, gender and dob → score 1', async () => {
    const res = await request(app)
      .post('/persons/verify')
      .send({ idNumber: ID.SOPHEA, firstNameKh: 'សុភា', lastNameKh: 'ចាន់', gender: 'F', dob: '1999-06-15' });
    expect(res.body.data).toEqual({ idNumber: ID.SOPHEA, score: 1, incorrectFields: [] });
  });

  it('no fields to compare → 422', async () => {
    const res = await request(app).post('/persons/verify').send({ idNumber: ID.SOPHEA });
    expect(res.status).toBe(422);
  });

  it('unknown person → 400, deceased person → 423', async () => {
    const unknown = await request(app).post('/persons/verify').send({ idNumber: ID.UNKNOWN, dob: '1999-06-15' });
    expect(unknown.status).toBe(400);
    const deceased = await request(app).post('/persons/verify').send({ idNumber: ID.HENG, firstNameEn: 'HENG' });
    expect(deceased.status).toBe(423);
    expect(deceased.body.error).toBe(423);
  });
});

describe('GET /persons/:idNumber/id-card', () => {
  it('returns the current card', async () => {
    const res = await request(app).get(`/persons/${ID.SOPHEA}/id-card`);
    expect(res.body.data).toEqual({
      idNumber: ID.SOPHEA,
      issuedDate: '2020-02-14',
      expiredDate: '2030-02-14',
      status: 'ACTIVE',
    });
    const expired = await request(app).get(`/persons/${ID.CHANTHOU}/id-card`);
    expect(expired.body.data.status).toBe('EXPIRED');
  });

  it('no card on record → 400', async () => {
    const res = await request(app).get(`/persons/${ID.HENG}/id-card`);
    expect(res.status).toBe(400);
  });
});

describe('GET /persons/:idNumber/household', () => {
  it('returns the active household, the person’s relationship and the active members', async () => {
    const res = await request(app).get(`/persons/${ID.SOPHEA}/household`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      householdId: 'HH-000001',
      villageCode: '14100101',
      tenure: 'OWNER',
      status: 'ACTIVE',
      relationshipToHead: 'CHILD',
      fromDate: '1999-06-15',
    });
    const members = res.body.data.members.map((m) => [m.idNumber, m.relationshipToHead]);
    expect(members[0]).toEqual([ID.VUTHY, 'HEAD']);
    expect(members).toHaveLength(4); // the deceased grandfather's ended membership is not listed
  });

  it('no active household → 400', async () => {
    const res = await request(app).get(`/persons/${ID.HENG}/household`);
    expect(res.status).toBe(400);
  });
});

describe('GET /gazetteer', () => {
  const codes = (res) => res.body.data.map((g) => g.code);

  it('without parent → provinces', async () => {
    expect(codes(await request(app).get('/gazetteer'))).toEqual(['12', '14']);
  });

  it('with parent → its children', async () => {
    expect(codes(await request(app).get('/gazetteer?parent=12'))).toEqual(['1201', '1204']);
    const villages = await request(app).get('/gazetteer?parent=120401');
    expect(villages.body.data[0]).toEqual({
      code: '12040101',
      level: 'VILLAGE',
      nameKh: 'ភូមិ១',
      nameEn: 'Phum 1',
      parentCode: '120401',
    });
  });

  it('unknown parent → 400', async () => {
    expect((await request(app).get('/gazetteer?parent=99')).status).toBe(400);
  });
});

describe('errors', () => {
  it('unknown route → 400 in the standard envelope', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 400, message: expect.any(String), data: null });
  });

  it('invalid JSON body → 422', async () => {
    const res = await request(app)
      .post('/persons/verify')
      .set('Content-Type', 'application/json')
      .send('{"idNumber": ');
    expect(res.status).toBe(422);
    expect(res.body.error).toBe(422);
  });
});

describe('POST /admin/import', () => {
  const person = (idNumber, extra = {}) => ({
    idNumber,
    firstNameKh: 'ក',
    lastNameKh: 'ខ',
    firstNameEn: 'A',
    lastNameEn: 'B',
    gender: 'F',
    dob: '2000-01-01',
    ...extra,
  });

  it('replaces all data and skips rows the schema rejects, saying why', async () => {
    const res = await request(app)
      .post('/admin/import')
      .send({
        gazetteer: [{ code: '12', level: 'PROVINCE', nameKh: 'ភ្នំពេញ', nameEn: 'Phnom Penh', parentCode: null }],
        persons: [person('100000001'), person('100000002', { gender: 'X' })],
        households: [{ householdId: 'GEN-000001', villageCode: '12010101', generated: true }],
        household_members: [
          { householdId: 'GEN-000001', idNumber: '100000001', relationshipToHead: 'HEAD', fromDate: '2026-01-01' },
          { householdId: 'GEN-000001', idNumber: '100000009', relationshipToHead: 'CHILD', fromDate: '2026-01-01' },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.data.imported).toMatchObject({ gazetteer: 1, persons: 1, households: 1, household_members: 1 });
    expect(res.body.data.skipped).toEqual([
      { table: 'persons', index: 1, reason: expect.stringMatching(/CHECK constraint failed/) },
      { table: 'household_members', index: 1, reason: expect.stringMatching(/FOREIGN KEY/) },
    ]);

    expect((await request(app).get(`/persons/${ID.SOPHEA}`)).status).toBe(400); // old data is gone
    const household = await request(app).get('/persons/100000001/household');
    expect(household.body.data).toMatchObject({ householdId: 'GEN-000001', generated: true });
  });

  it('body that is not an object of tables → 422', async () => {
    expect((await request(app).post('/admin/import').send([1, 2])).status).toBe(422);
  });
});

describe('POST /admin/reset', () => {
  it('reloads the placeholder data', async () => {
    db.prepare("UPDATE households SET status = 'CLOSED'").run();
    db.prepare('DELETE FROM id_cards').run();

    const res = await request(app).post('/admin/reset');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ source: 'placeholder', loaded: { persons: 9, households: 3, id_cards: 8 } });

    const household = await request(app).get(`/persons/${ID.SOPHEA}/household`);
    expect(household.body.data.status).toBe('ACTIVE');
  });

  it('after an import, reloads the imported data instead (organizer data survives a demo reset)', async () => {
    const organizer = {
      persons: [{ idNumber: '200000001', firstNameKh: 'ក', lastNameKh: 'ខ', firstNameEn: 'A', lastNameEn: 'B', gender: 'M', dob: '1990-01-01' }],
    };
    await request(app).post('/admin/import').send(organizer);
    db.prepare("UPDATE persons SET status = 'DECEASED'").run(); // a demo change

    const res = await request(app).post('/admin/reset');
    expect(res.body.data).toMatchObject({ source: 'last import', loaded: { persons: 1 } });
    expect((await request(app).get('/persons/200000001')).body.data.status).toBe('ALIVE');
    expect((await request(app).get(`/persons/${ID.SOPHEA}`)).status).toBe(400);
  });
});
