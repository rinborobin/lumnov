// Small CSV reader: quoted fields, "" escapes, line breaks inside quotes, BOM, CRLF.
// The delimiter (comma, semicolon or tab) is guessed from the header line, since Excel
// exports semicolons in some locales.

export function parseCsv(text) {
  const clean = text.replace(/^﻿/, '');
  const delimiter = guessDelimiter(clean.split(/\r?\n/, 1)[0]);
  const records = readRecords(clean, delimiter).filter((r) => r.some((cell) => cell.trim() !== ''));
  if (records.length === 0) return [];

  const header = records[0].map((h) => h.trim());
  return records.slice(1).map((cells) => Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ''])));
}

function guessDelimiter(headerLine) {
  const counts = [',', ';', '\t'].map((d) => [d, headerLine.split(d).length]);
  return counts.sort((a, b) => b[1] - a[1])[0][0];
}

function readRecords(text, delimiter) {
  const records = [];
  let record = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      record.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      record.push(cell);
      records.push(record);
      record = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || record.length > 0) {
    record.push(cell);
    records.push(record);
  }
  return records;
}
