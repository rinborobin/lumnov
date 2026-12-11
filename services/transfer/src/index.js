import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { openDb } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// npm runs workspace scripts from services/transfer, so point dotenv at the repo root .env.
dotenv.config({ path: path.resolve(here, '../../../.env'), quiet: true });

const url = new URL(process.env.TRANSFER_URL || 'http://localhost:4001');
const port = Number(url.port) || 4001;
const config = {
  gatewayUrl: process.env.GATEWAY_URL || 'http://localhost:4000',
  gdiHubUrl: process.env.GDI_HUB_URL || 'http://localhost:4100',
};

const db = openDb(path.resolve(here, '../transfer.db'));

createApp(db, config).listen(port, () => {
  console.log(`transfer listening on port ${port}, CamDX at ${config.gatewayUrl}`);
});
