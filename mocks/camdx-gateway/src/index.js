import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { openDb } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// npm runs workspace scripts from mocks/camdx-gateway, so point dotenv at the repo root .env.
dotenv.config({ path: path.resolve(here, '../../../.env'), quiet: true });

const url = new URL(process.env.GATEWAY_URL || 'http://localhost:4000');
const port = Number(url.port) || 4000;

// {MEMBER}/{SUBSYSTEM} → provider base URL.
const providers = {
  'MOI/GDI': process.env.GDI_HUB_URL || 'http://localhost:4100',
};
// --no-consent: mocks-only setup (npm run dev:mocks), no transfer service to ask.
const consentCheckUrl = process.argv.includes('--no-consent') ? null : process.env.CONSENT_CHECK_URL || null;

const db = openDb(path.resolve(here, '../camdx-gateway.db'));

createApp(db, { providers, consentCheckUrl }).listen(port, () => {
  console.log(`camdx-gateway listening on port ${port}`);
  console.log('routes:', providers);
  console.log(`consent check: ${consentCheckUrl ?? 'skipped (CONSENT_CHECK_URL not set)'}`);
});
