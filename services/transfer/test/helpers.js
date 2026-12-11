// The whole chain in-process: transfer → camdx-gateway (consent check ON) → gdi-hub.
import { createApp as createGatewayApp } from '../../../mocks/camdx-gateway/src/app.js';
import { openDb as openGatewayDb } from '../../../mocks/camdx-gateway/src/db.js';
import { createApp as createGdiApp } from '../../../mocks/gdi-hub/src/app.js';
import { loadDataset, openDb as openGdiDb, readPlaceholder } from '../../../mocks/gdi-hub/src/db.js';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

function stop(server) {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(resolve));
}

export async function setupStack() {
  const gdiDb = openGdiDb(':memory:');
  loadDataset(gdiDb, readPlaceholder());
  const gdiHub = await listen(createGdiApp(gdiDb, { logRequests: false }));

  const config = { gatewayUrl: null, gdiHubUrl: gdiHub.url };
  const db = openDb(':memory:');
  const app = createApp(db, config, { logRequests: false });
  const transfer = await listen(app);

  const gatewayDb = openGatewayDb(':memory:');
  const gateway = await listen(
    createGatewayApp(gatewayDb, {
      providers: { 'MOI/GDI': gdiHub.url },
      consentCheckUrl: `${transfer.url}/consents`,
      logRequests: false,
    }),
  );
  config.gatewayUrl = gateway.url;

  return {
    app,
    db,
    gdiDb,
    gatewayDb,
    close: () => Promise.all([gdiHub, transfer, gateway].map((s) => stop(s.server))),
  };
}
