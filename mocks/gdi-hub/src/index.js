import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { loadDataset, openDb, readPlaceholder } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// npm runs workspace scripts from mocks/gdi-hub, so point dotenv at the repo root .env.
dotenv.config({ path: path.resolve(here, '../../../.env'), quiet: true });

const url = new URL(process.env.GDI_HUB_URL || 'http://localhost:4100');
const port = Number(url.port) || 4100;

const db = openDb(path.resolve(here, '../gdi-hub.db'));
if (db.prepare('SELECT COUNT(*) AS n FROM persons').get().n === 0) {
  console.log('Empty database: loading placeholder data', loadDataset(db, readPlaceholder()));
}

createApp(db).listen(port, () => {
  console.log(`gdi-hub listening on port ${port}`);
});
