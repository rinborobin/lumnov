import http from 'node:http';
import express from 'express';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';

export const TRANSFER = 'CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER';
export const IDPOOR = 'CAMBODIA/GOV/MOP/IDPOOR';
export const GDI = '/r1/CAMBODIA/GOV/MOI/GDI';

export function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

function stop(server) {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(resolve));
}

// Stand-in for gdi-hub: records every call. Move-in answers 409, anything else echoes the path.
function fakeProvider() {
  const calls = [];
  const app = express();
  app.use(express.raw({ type: () => true }));
  app.use((req, res) => {
    calls.push({
      method: req.method,
      url: req.originalUrl,
      headers: req.headers,
      body: req.body?.length ? JSON.parse(req.body) : undefined,
    });
    if (req.path === '/residence/move-in') {
      return res.status(409).json({ error: 409, message: 'Already has an active residence', data: null });
    }
    res.json({ error: 0, message: 'Success', data: { echo: req.path } });
  });
  return { app, calls };
}

// Stand-in for the transfer service's consent check: { requestId: active }.
function fakeConsent(consents) {
  const calls = [];
  const app = express();
  app.get('/consents/:requestId', (req, res) => {
    calls.push(req.params.requestId);
    if (!(req.params.requestId in consents)) {
      return res.status(400).json({ error: 400, message: 'Consent not found', data: null });
    }
    res.json({ error: 0, message: 'Success', data: { active: consents[req.params.requestId] } });
  });
  return { app, calls };
}

// A URL where nothing is listening.
export async function deadUrl() {
  const { server, url } = await listen(express());
  await stop(server);
  return url;
}

// Gateway on an in-memory db, routing MOI/GDI to a fake provider.
// consent: omit for the mocks-only phase (check skipped), { requestId: active } to fake the check,
// or a URL string to point the check somewhere else.
export async function setup({ consent, providerUrl } = {}) {
  const servers = [];
  const provider = fakeProvider();
  const providerServer = await listen(provider.app);
  servers.push(providerServer.server);

  let consentCheckUrl = null;
  let consentCalls = [];
  if (typeof consent === 'string') {
    consentCheckUrl = consent;
  } else if (consent) {
    const fake = fakeConsent(consent);
    const consentServer = await listen(fake.app);
    servers.push(consentServer.server);
    consentCheckUrl = `${consentServer.url}/consents`;
    consentCalls = fake.calls;
  }

  const db = openDb(':memory:');
  const app = createApp(db, {
    providers: { 'MOI/GDI': providerUrl ?? providerServer.url },
    consentCheckUrl,
    logRequests: false,
  });
  return {
    app,
    db,
    providerCalls: provider.calls,
    consentCalls,
    close: () => Promise.all(servers.map(stop)),
  };
}

// Sends the path exactly as written. supertest and fetch would clean up "..", "%2e%2e" and "\".
export async function rawRequest(app, method, path, headers = {}) {
  const { server } = await listen(app);
  try {
    return await new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port: server.address().port, method, path, headers },
        (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
        },
      );
      req.on('error', reject);
      req.end();
    });
  } finally {
    await stop(server);
  }
}

export function logRows(db) {
  return db.prepare('SELECT * FROM exchange_log ORDER BY id').all();
}
