import express from 'express';
import { exchangeHandler } from './exchange.js';
import { ApiError, errorHandler, notFound, requestLogger, send } from './http.js';

// providers: { 'MOI/GDI': baseUrl }. consentCheckUrl: null skips the consent check.
export function createApp(db, { providers, consentCheckUrl = null, logRequests = true }) {
  const app = express();
  if (logRequests) app.use(requestLogger);

  app.get('/health', (_req, res) => {
    // consentCheck tells scripts which setup is running (the mocks-only smoke test needs "skipped").
    res.json({ error: 0, message: 'ok', data: { service: 'camdx-gateway', consentCheck: consentCheckUrl ? 'on' : 'skipped' } });
  });

  // Admin endpoints: not routed through the checks and not written to exchange_log.
  app.get('/log', (req, res) => {
    const { requestId } = req.query;
    const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
      throw new ApiError(422, 'limit must be a whole number from 1 to 1000');
    }
    if (requestId !== undefined && typeof requestId !== 'string') throw new ApiError(422, 'requestId must be a single value');

    const rows = requestId
      ? db.prepare('SELECT * FROM exchange_log WHERE requestId = ? ORDER BY id DESC LIMIT ?').all(requestId, limit)
      : db.prepare('SELECT * FROM exchange_log ORDER BY id DESC LIMIT ?').all(limit);
    send(res, rows);
  });

  app.get('/members', (_req, res) => {
    send(res, db.prepare('SELECT client, name FROM members ORDER BY client').all());
  });

  app.get('/rules', (_req, res) => {
    send(
      res,
      db.prepare('SELECT client, provider, method, pathPattern FROM access_rules ORDER BY client, provider, method, pathPattern').all(),
    );
  });

  // Demo only: empty the exchange log between demo runs. Members and rules are not touched.
  app.post('/admin/reset', (_req, res) => {
    const { changes } = db.prepare('DELETE FROM exchange_log').run();
    send(res, { deletedLogRows: changes }, 'Exchange log cleared');
  });

  // The exchange. Bodies are passed through as raw bytes; the provider parses them.
  app.use('/r1', express.raw({ type: () => true, limit: '1mb' }), exchangeHandler(db, { providers, consentCheckUrl }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
