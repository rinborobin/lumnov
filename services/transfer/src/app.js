import express from 'express';
import { clearAll } from './db.js';
import { DEMO_CITIZENS, DEMO_OFFICERS } from './demo.js';
import { createGatewayClient } from './gateway-client.js';
import { ApiError, errorHandler, notFound, requestLogger, send } from './http.js';
import { createWorkflow } from './workflow.js';

// config: { gatewayUrl, gdiHubUrl }. Read on each call, so tests can fill it in after start-up.
export function createApp(db, config, { logRequests = true } = {}) {
  const gdi = createGatewayClient(config);
  const flow = createWorkflow(db, gdi);
  const app = express();
  if (logRequests) app.use(requestLogger);
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ error: 0, message: 'ok', data: { service: 'transfer' } });
  });

  // ----- sign-in stand-ins -----
  app.get('/demo/identities', (_req, res) => {
    send(res, { citizens: DEMO_CITIZENS, officers: DEMO_OFFICERS });
  });

  // ----- citizen -----
  app.post('/applications', async (req, res) => send(res, await flow.start(req.body)));
  app.get('/applications', (req, res) => send(res, flow.list(req.query)));
  app.get('/applications/:id', (req, res) => send(res, flow.get(req.params.id)));
  app.post('/applications/:id/submit', async (req, res) => send(res, await flow.submit(req.params.id, req.body)));
  app.post('/applications/:id/cancel', (req, res) => send(res, flow.cancel(req.params.id)));

  // Address pickers: gazetteer through CamDX, under the application's consent.
  app.get('/gazetteer', async (req, res) => {
    const { applicationId, parent } = req.query;
    if (typeof applicationId !== 'string') throw new ApiError(422, 'applicationId is required');
    send(res, await flow.gazetteerFor(applicationId, typeof parent === 'string' ? parent : undefined));
  });

  // ----- officer -----
  app.post('/applications/:id/approve', async (req, res) => send(res, await flow.approve(req.params.id, req.body)));
  app.post('/applications/:id/reject', (req, res) => send(res, flow.reject(req.params.id, req.body)));
  app.post('/applications/:id/retry', async (req, res) => send(res, await flow.retry(req.params.id, req.body)));

  // Residence books: the paper catching up with the registry, at the new and the old commune.
  app.get('/book-tasks', (req, res) => send(res, flow.bookTasks(req.query.commune)));
  app.post('/book-tasks/:id/printed', (req, res) => send(res, flow.markPrinted(req.params.id, req.body)));
  app.post('/book-tasks/:id/done', (req, res) => send(res, flow.markDone(req.params.id, req.body)));

  // What crossed CamDX for this application (the gateway's exchange log).
  app.get('/applications/:id/exchange-log', async (req, res) => {
    flow.load(req.params.id);
    send(res, await gdi.log(req.params.id));
  });

  // Latest crossings of all applications, for the demo's live ledger.
  app.get('/exchange-log', async (_req, res) => send(res, await gdi.log(undefined, 40)));

  // ----- for the gateway -----
  app.get('/consents/:requestId', (req, res) => send(res, flow.consent(req.params.requestId)));

  // ----- demo controls -----
  // Back to a clean demo: placeholder registry, empty exchange log, no applications.
  app.post('/demo/reset', async (_req, res) => {
    for (const url of [`${config.gdiHubUrl}/admin/reset`, `${config.gatewayUrl}/admin/reset`]) {
      const response = await fetch(url, { method: 'POST' }).catch(() => null);
      if (!response?.ok) throw new ApiError(504, `Reset failed at ${url}`);
    }
    clearAll(db);
    flow.clearCache();
    send(res, { reset: true }, 'Demo data reset');
  });

  // Show CamDX refusing calls, live.
  app.post('/demo/probe', async (req, res) => {
    const { kind, applicationId } = req.body ?? {};
    if (kind === 'unknown-client') {
      const client = 'CAMBODIA/GOV/XYZ/UNKNOWN';
      const result = await gdi.probe('/persons/010682723', { requestId: applicationId ?? 'MV-DEMO', client });
      return send(res, { call: `GET /persons/010682723 as ${client}`, result });
    }
    if (kind === 'closed-consent') {
      const app = flow.get(applicationId);
      if (app.consent.active) throw new ApiError(422, `Consent for ${applicationId} is still active: close the application first`);
      const result = await gdi.probe(`/persons/${app.idNumber}`, { requestId: applicationId });
      return send(res, { call: `GET /persons/${app.idNumber} under ${applicationId} (consent closed)`, result });
    }
    throw new ApiError(422, 'kind must be unknown-client or closed-consent');
  });

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
