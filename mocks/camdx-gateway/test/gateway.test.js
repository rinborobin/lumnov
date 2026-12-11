import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { deadUrl, GDI, IDPOOR, logRows, rawRequest, setup, TRANSFER } from './helpers.js';

let ctx;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const call = (method, path, { client = TRANSFER, requestId = 'MV-0001' } = {}) => {
  let req = request(ctx.app)[method](path);
  if (client) req = req.set('X-Road-Client', client);
  if (requestId) req = req.set('X-Request-Id', requestId);
  return req;
};

describe('forwarding', () => {
  it('forwards method, path remainder, query, JSON body and the X-Road headers', async () => {
    ctx = await setup();
    const res = await call('post', `${GDI}/persons/verify?trace=1`).send({ idNumber: '010682723', firstNameEn: 'SOPHIA' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ error: 0, message: 'Success', data: { echo: '/persons/verify' } });
    expect(ctx.providerCalls).toHaveLength(1);
    const [forwarded] = ctx.providerCalls;
    expect(forwarded).toMatchObject({
      method: 'POST',
      url: '/persons/verify?trace=1',
      body: { idNumber: '010682723', firstNameEn: 'SOPHIA' },
    });
    expect(forwarded.headers['x-road-client']).toBe(TRANSFER);
    expect(forwarded.headers['x-request-id']).toBe('MV-0001');
  });

  it('returns the provider response unchanged, error statuses included', async () => {
    ctx = await setup();
    const res = await call('post', `${GDI}/residence/move-in`).send({ idNumber: '010682723' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 409, message: 'Already has an active residence', data: null });
  });
});

describe('check 1: X-Road-Client present and known → else 421', () => {
  it('missing client header → 421 (HTTP 403), provider not called', async () => {
    ctx = await setup();
    const res = await call('get', `${GDI}/persons/010682723`, { client: null });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 421, message: expect.any(String), data: null });
    expect(ctx.providerCalls).toHaveLength(0);
  });

  it('unknown client → 421', async () => {
    ctx = await setup();
    const res = await call('get', `${GDI}/persons/010682723`, { client: 'CAMBODIA/GOV/XYZ/UNKNOWN' });
    expect(res.body.error).toBe(421);
    expect(ctx.providerCalls).toHaveLength(0);
  });
});

describe('check 2: an access rule allows client + provider + method + path → else 421', () => {
  it('a trailing * covers deeper paths: RESIDENCE-TRANSFER may GET /persons/{id}/household', async () => {
    ctx = await setup();
    expect((await call('get', `${GDI}/persons/010682723/household`)).status).toBe(200);
    expect((await call('get', `${GDI}/persons/010682723/id-card`)).status).toBe(200);
  });

  it('IDPoor may read a household and nothing else', async () => {
    ctx = await setup();
    const opts = { client: IDPOOR };
    expect((await call('get', `${GDI}/persons/010682723/household`, opts)).status).toBe(200);
    expect((await call('get', `${GDI}/persons/010682723`, opts)).body.error).toBe(421);
    expect((await call('post', `${GDI}/residence/move-in`, opts)).body.error).toBe(421);
    expect(ctx.providerCalls).toHaveLength(1);
  });

  it('wrong method → 421', async () => {
    ctx = await setup();
    expect((await call('delete', `${GDI}/persons/010682723`)).body.error).toBe(421);
    expect((await call('get', `${GDI}/residence/move-in`)).body.error).toBe(421);
  });

  it('provider with no rule (IDPoor updates are out of scope) → 421', async () => {
    ctx = await setup();
    const res = await call('post', '/r1/CAMBODIA/GOV/MOP/IDPOOR/address-updates').send({});
    expect(res.body.error).toBe(421);
  });

  it('path not shaped /r1/CAMBODIA/GOV/{MEMBER}/{SUBSYSTEM}/... → 421', async () => {
    ctx = await setup();
    expect((await call('get', '/r1/CAMBODIA/GOV/MOI/GDI')).body.error).toBe(421);
    expect((await call('get', '/r1/OTHER/GOV/MOI/GDI/persons/010682723')).body.error).toBe(421);
  });

  it.each([
    ['..', `${GDI}/residence/../admin/reset`],
    ['encoded ..', `${GDI}/residence/%2e%2e/admin/reset`],
    ['encoded slash', `${GDI}/residence/x%2F..%2F..%2Fadmin%2Freset`],
    ['backslash', `${GDI}/residence/x\\..\\..\\admin\\reset`],
    ['empty segment', `${GDI}/residence//move-in`],
  ])('path trick (%s) cannot escape an allowed prefix → 421, provider not called', async (_name, path) => {
    ctx = await setup();
    const res = await rawRequest(ctx.app, 'POST', path, { 'X-Road-Client': TRANSFER, 'X-Request-Id': 'MV-0001' });
    expect(res.body.error).toBe(421);
    expect(ctx.providerCalls).toHaveLength(0);
  });
});

describe('check 3: consent', () => {
  it('CONSENT_CHECK_URL not set → check skipped, logged as "skipped"', async () => {
    ctx = await setup();
    expect((await call('get', `${GDI}/persons/010682723`)).status).toBe(200);
    expect(logRows(ctx.db)[0].consent).toBe('skipped');
  });

  it('missing X-Request-Id → 403', async () => {
    ctx = await setup();
    const res = await call('get', `${GDI}/persons/010682723`, { requestId: null });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe(403);
    expect(ctx.providerCalls).toHaveLength(0);
  });

  it('active consent → forwarded, logged as "ok"', async () => {
    ctx = await setup({ consent: { 'MV-0001': true } });
    expect((await call('get', `${GDI}/persons/010682723`)).status).toBe(200);
    expect(ctx.consentCalls).toEqual(['MV-0001']);
    expect(logRows(ctx.db)[0].consent).toBe('ok');
  });

  it('inactive or unknown consent → 403, provider not called, logged as "missing"', async () => {
    ctx = await setup({ consent: { 'MV-0001': false } });
    expect((await call('get', `${GDI}/persons/010682723`)).body.error).toBe(403);
    expect((await call('get', `${GDI}/persons/010682723`, { requestId: 'MV-9999' })).body.error).toBe(403);
    expect(ctx.providerCalls).toHaveLength(0);
    expect(logRows(ctx.db).map((r) => r.consent)).toEqual(['missing', 'missing']);
  });

  it('consent service unreachable → 504, provider not called', async () => {
    ctx = await setup({ consent: `${await deadUrl()}/consents` });
    const res = await call('get', `${GDI}/persons/010682723`);
    expect(res.status).toBe(504);
    expect(res.body.error).toBe(504);
    expect(ctx.providerCalls).toHaveLength(0);
    expect(logRows(ctx.db)[0]).toMatchObject({ result: 'DENIED', errorCode: 504 });
  });

  it('runs after checks 1 and 2: denied calls never reach the consent service', async () => {
    ctx = await setup({ consent: { 'MV-0001': true } });
    await call('get', `${GDI}/persons/010682723`, { client: 'CAMBODIA/GOV/XYZ/UNKNOWN' });
    await call('delete', `${GDI}/persons/010682723`);
    expect(ctx.consentCalls).toEqual([]);
  });
});

describe('check 4: forward, network error → 504', () => {
  it('provider unreachable → 504 in the standard envelope', async () => {
    ctx = await setup({ providerUrl: await deadUrl() });
    const res = await call('get', `${GDI}/persons/010682723`);
    expect(res.status).toBe(504);
    expect(res.body).toEqual({ error: 504, message: expect.any(String), data: null });
    expect(logRows(ctx.db)[0]).toMatchObject({ result: 'ALLOWED', errorCode: 504 });
  });
});

describe('check 5: one exchange_log row per call, denied calls included', () => {
  it('writes allowed and denied calls with all fields', async () => {
    ctx = await setup();
    await call('get', `${GDI}/persons/010682723?x=1`);
    await call('post', `${GDI}/residence/move-in`).send({});
    await call('get', `${GDI}/persons/010682723`, { client: 'CAMBODIA/GOV/XYZ/UNKNOWN' });

    const rows = logRows(ctx.db);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      id: 1,
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      client: TRANSFER,
      provider: 'MOI/GDI',
      method: 'GET',
      path: '/persons/010682723?x=1',
      requestId: 'MV-0001',
      result: 'ALLOWED',
      errorCode: 0,
      consent: 'skipped',
      durationMs: expect.any(Number),
    });
    expect(rows[1]).toMatchObject({ result: 'ALLOWED', errorCode: 409 }); // the provider's own error code
    expect(rows[2]).toMatchObject({
      client: 'CAMBODIA/GOV/XYZ/UNKNOWN',
      result: 'DENIED',
      errorCode: 421,
      consent: null,
    });
  });

  it('logs a call whose path is rejected', async () => {
    ctx = await setup();
    await rawRequest(ctx.app, 'POST', `${GDI}/residence/../admin/reset`, { 'X-Road-Client': TRANSFER, 'X-Request-Id': 'MV-0001' });
    expect(logRows(ctx.db)).toMatchObject([{ result: 'DENIED', errorCode: 421, provider: null }]);
  });
});

describe('admin endpoints (no checks, not logged)', () => {
  it('GET /health', async () => {
    ctx = await setup();
    const res = await request(ctx.app).get('/health');
    expect(res.body).toEqual({ error: 0, message: 'ok', data: { service: 'camdx-gateway', consentCheck: 'skipped' } });
  });

  it('GET /health says when the consent check is on', async () => {
    ctx = await setup({ consent: {} });
    expect((await request(ctx.app).get('/health')).body.data.consentCheck).toBe('on');
  });

  it('POST /admin/reset empties the exchange log but keeps members and rules', async () => {
    ctx = await setup();
    await call('get', `${GDI}/persons/010682723`);
    const res = await request(ctx.app).post('/admin/reset');
    expect(res.body.data).toEqual({ deletedLogRows: 1 });
    expect(logRows(ctx.db)).toEqual([]);
    expect((await request(ctx.app).get('/rules')).body.data).toHaveLength(5);
  });

  it('GET /log filters by requestId, newest first, with a limit', async () => {
    ctx = await setup();
    await call('get', `${GDI}/persons/010682723`);
    await call('get', `${GDI}/gazetteer`, { requestId: 'MV-0002' });
    await call('get', `${GDI}/persons/010682723/household`);

    const all = await request(ctx.app).get('/log');
    expect(all.body.data.map((r) => r.id)).toEqual([3, 2, 1]);
    const mine = await request(ctx.app).get('/log?requestId=MV-0001');
    expect(mine.body.data.map((r) => r.path)).toEqual(['/persons/010682723/household', '/persons/010682723']);
    const latest = await request(ctx.app).get('/log?limit=1');
    expect(latest.body.data.map((r) => r.id)).toEqual([3]);
    expect(logRows(ctx.db)).toHaveLength(3); // reading the log is not logged
  });

  it('GET /log with a bad limit → 422', async () => {
    ctx = await setup();
    expect((await request(ctx.app).get('/log?limit=abc')).status).toBe(422);
    expect((await request(ctx.app).get('/log?limit=0')).status).toBe(422);
  });

  it('GET /members and GET /rules show the seed', async () => {
    ctx = await setup();
    const members = await request(ctx.app).get('/members');
    expect(members.body.data.map((m) => m.client)).toEqual([TRANSFER, IDPOOR]);

    const rules = await request(ctx.app).get('/rules');
    expect(rules.body.data.map((r) => `${r.client} ${r.provider} ${r.method} ${r.pathPattern}`)).toEqual([
      `${TRANSFER} MOI/GDI GET /gazetteer`,
      `${TRANSFER} MOI/GDI GET /persons/*`,
      `${TRANSFER} MOI/GDI POST /persons/verify`,
      `${TRANSFER} MOI/GDI POST /residence/*`,
      `${IDPOOR} MOI/GDI GET /persons/*/household`,
    ]);
  });
});
