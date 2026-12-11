#!/usr/bin/env node
// Load data files into gdi-hub.
//   node mocks/adapter/import.js <file> [<file> ...] [--mapping <file>] [--table <name>] [--dry-run]
// A .json file is an array (one table) or an object of arrays (one table per key).
// A .csv file is one table. The table name is the file name or the key, unless --table is given.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { parseCsv } from './src/csv.js';
import { buildDataset } from './src/transform.js';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../.env'), quiet: true });
const GDI_HUB_URL = process.env.GDI_HUB_URL || 'http://localhost:4100';

const args = parseArgs(process.argv.slice(2));
if (args.files.length === 0) {
  console.error('Usage: npm run import -- <file> [<file> ...] [--mapping <file>] [--table <name>] [--dry-run]');
  process.exit(1);
}

const mappingFile = args.mapping ?? path.join(here, 'mapping.json');
const mapping = JSON.parse(fs.readFileSync(mappingFile, 'utf8'));
const rawTables = args.files.flatMap((file) => readTables(file, args.table));
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' });
const { dataset, sources, report } = buildDataset(rawTables, mapping, { today });

console.log(`Mapping: ${path.relative(process.cwd(), mappingFile)}`);
if (args.dryRun) {
  printReport(report, countRows(dataset), 'would import');
  console.log('\nDry run: nothing was sent to gdi-hub.');
  process.exit(0);
}

let result;
try {
  const response = await fetch(`${GDI_HUB_URL}/admin/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dataset),
  });
  result = await response.json();
} catch {
  console.error(`\ngdi-hub is not reachable at ${GDI_HUB_URL}. Start it with: npm run dev:mocks`);
  process.exit(1);
}
if (result.error !== 0) {
  console.error(`\ngdi-hub refused the import: ${result.message}`);
  process.exit(1);
}

for (const s of result.data.skipped) {
  report.skipped.push({ table: s.table, source: sources[s.table]?.[s.index] ?? `row ${s.index}`, reason: s.reason });
}
printReport(report, result.data.imported, 'imported');
console.log(`\nLoaded into gdi-hub at ${GDI_HUB_URL}.`);

function parseArgs(argv) {
  const out = { files: [], dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dry-run') out.dryRun = true;
    else if (argv[i] === '--mapping') out.mapping = argv[++i];
    else if (argv[i] === '--table') out.table = argv[++i];
    else out.files.push(argv[i]);
  }
  return out;
}

function readTables(file, tableOverride) {
  const text = fs.readFileSync(file, 'utf8');
  const base = path.basename(file, path.extname(file));
  const name = path.basename(file);
  if (/\.csv$/i.test(file)) {
    // Line numbers assume one line per record (header is line 1).
    return [{ name: tableOverride ?? base, rows: parseCsv(text), locate: (i) => `${name}:${i + 2}` }];
  }
  const json = JSON.parse(text.replace(/^﻿/, ''));
  if (Array.isArray(json)) {
    return [{ name: tableOverride ?? base, rows: json, locate: (i) => `${name}[${i}]` }];
  }
  return Object.entries(json)
    .filter(([key, rows]) => !key.startsWith('_') && Array.isArray(rows))
    .map(([key, rows]) => ({ name: key, rows, locate: (i) => `${name} ${key}[${i}]` }));
}

function countRows(dataset) {
  return Object.fromEntries(Object.entries(dataset).map(([table, rows]) => [table, rows.length]));
}

function printReport(report, counts, verb) {
  const tables = [...new Set([...Object.keys(report.read), ...Object.keys(counts)])];
  const skippedBy = (t) => report.skipped.filter((s) => s.table === t).length;
  console.log(`\n${'table'.padEnd(20)}${'read'.padStart(7)}${verb.padStart(14)}${'skipped'.padStart(9)}`);
  for (const t of tables) {
    const read = report.read[t] ?? '-';
    console.log(`${t.padEnd(20)}${String(read).padStart(7)}${String(counts[t] ?? 0).padStart(14)}${String(skippedBy(t)).padStart(9)}`);
  }

  if (report.generatedHouseholds) {
    console.log(`\nGenerated ${report.generatedHouseholds} households from person addresses (marked generated: true).`);
  }
  if (report.skipped.length) {
    console.log(`\nSkipped rows (${report.skipped.length}):`);
    for (const s of report.skipped.slice(0, 30)) console.log(`  ${s.table.padEnd(18)} ${s.source.padEnd(28)} ${s.reason}`);
    if (report.skipped.length > 30) console.log(`  … ${report.skipped.length - 30} more`);
  }
  for (const [table, columns] of Object.entries(report.ignoredColumns)) {
    console.log(`\nIgnored columns in ${table} (not in mapping): ${columns.join(', ')}`);
  }
  if (report.ignoredTables.length) {
    console.log(`\nIgnored tables (not ours, not in _tables): ${report.ignoredTables.join(', ')}`);
  }
  if (Object.keys(report.notes).length) {
    console.log('\nFixed on the way in:');
    for (const [text, count] of Object.entries(report.notes)) console.log(`  ${text}: ${count}`);
  }
  for (const warning of report.warnings) console.log(`\nWARNING: ${warning}`);
}
