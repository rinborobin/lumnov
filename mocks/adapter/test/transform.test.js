import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildDataset } from '../src/transform.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file) => JSON.parse(fs.readFileSync(path.join(here, '..', file), 'utf8'));
const mapping = read('mapping.json');
const today = '2026-12-08';

const raw = (name, rows) => ({ name, rows, locate: (i) => `${name}:${i + 2}` });
const person = (extra = {}) => ({
  idNumber: '010682723',
  firstNameKh: 'សុភា',
  lastNameKh: 'ចាន់',
  firstNameEn: 'SOPHEA',
  lastNameEn: 'CHAN',
  gender: 'F',
  dob: '1999-06-15',
  ...extra,
});

describe('identity mapping', () => {
  it('passes the placeholder dataset through unchanged, with nothing skipped', () => {
    const placeholder = read('placeholder.json');
    const tables = Object.entries(placeholder)
      .filter(([key]) => !key.startsWith('_'))
      .map(([key, rows]) => raw(key, rows));
    const { dataset, report } = buildDataset(tables, mapping, { today });

    expect(report.skipped).toEqual([]);
    expect(report.warnings).toEqual([]);
    for (const [table, rows] of Object.entries(dataset)) expect(rows).toEqual(placeholder[table]);
  });
});

describe('their names and formats → ours', () => {
  const theirMapping = {
    _tables: { citizens: 'persons' },
    _values: { 'persons.gender': { Male: 'M', Female: 'F' } },
    persons: { nid: 'idNumber', given_kh: 'firstNameKh', family_kh: 'lastNameKh', given_en: 'firstNameEn', family_en: 'lastNameEn', sex: 'gender', birth: 'dob' },
  };
  const citizen = { nid: '10682723', given_kh: 'សុភា', family_kh: 'ចាន់', given_en: 'Sophea', family_en: 'Chan', sex: 'Female', birth: '15/06/1999', phone: '012 345 678' };

  it('renames tables, fields and values, and repairs common spreadsheet damage', () => {
    const { dataset, report } = buildDataset([raw('citizens', [citizen])], theirMapping, { today });
    expect(dataset.persons).toEqual([person()]);
    expect(report.ignoredColumns).toEqual({ persons: ['phone'] });
    expect(Object.keys(report.notes)).toEqual([
      'idNumber: put back leading zeros (spreadsheets drop them)',
      'dates: read d/m/yyyy as day first',
    ]);
  });

  it('reports tables it does not know', () => {
    const { report } = buildDataset([raw('vehicles', [{ plate: '2A-1234' }])], theirMapping, { today });
    expect(report.ignoredTables).toEqual(['vehicles']);
  });

  it('converts Excel day numbers and date-times', () => {
    const { dataset } = buildDataset([raw('persons', [person({ dob: 36326 }), person({ idNumber: '010682724', dob: '1999-06-15T00:00:00Z' })])], mapping, { today });
    expect(dataset.persons.map((p) => p.dob)).toEqual(['1999-06-15', '1999-06-15']);
  });

  it('puts back a lost leading zero on gazetteer codes', () => {
    const { dataset } = buildDataset(
      [raw('gazetteer', [{ code: 1, level: 'province', nameKh: 'បន្ទាយមានជ័យ', nameEn: 'Banteay Meanchey', parentCode: '' }])],
      mapping,
      { today },
    );
    expect(dataset.gazetteer[0]).toMatchObject({ code: '01', level: 'PROVINCE', parentCode: null });
  });
});

describe('validation', () => {
  it('skips rows with missing required fields or unreadable values, saying where and why', () => {
    const rows = [
      person(),
      person({ firstNameEn: '' }),
      person({ idNumber: 'AB123' }),
      person({ dob: 'June 1999' }),
      person({ dob: '14/14/1990' }),
    ];
    const { dataset, report } = buildDataset([raw('persons', rows)], mapping, { today });
    expect(dataset.persons).toHaveLength(1);
    expect(report.skipped).toEqual([
      { table: 'persons', source: 'persons:3', reason: 'missing firstNameEn' },
      { table: 'persons', source: 'persons:4', reason: 'idNumber must be 9 digits (got "AB123")' },
      { table: 'persons', source: 'persons:5', reason: 'dob is not a date we can read (got "June 1999")' },
      { table: 'persons', source: 'persons:6', reason: 'dob is not a date we can read (got "14/14/1990")' },
    ]);
  });
});

describe('generated households', () => {
  const people = [
    person({ idNumber: '100000001', villageCode: '12040101', houseNo: '7', relationshipToHead: 'child' }),
    person({ idNumber: '100000002', villageCode: '12040101', houseNo: '7', relationshipToHead: 'head', tenure: 'renter' }),
    person({ idNumber: '100000003', villageCode: '14100101', houseNo: '1' }),
    person({ idNumber: '100000004' }),
    person({ idNumber: '100000005', villageCode: '14100101', houseNo: '1', status: 'DECEASED' }),
  ];

  it('makes one household per distinct address, with a head, when the data has none', () => {
    const { dataset, report } = buildDataset([raw('persons', people)], mapping, { today });

    expect(report.generatedHouseholds).toBe(2);
    expect(dataset.households).toEqual([
      { householdId: 'GEN-000001', villageCode: '12040101', houseNo: '7', street: null, tenure: 'RENTER', status: 'ACTIVE', generated: true },
      { householdId: 'GEN-000002', villageCode: '14100101', houseNo: '1', street: null, tenure: null, status: 'ACTIVE', generated: true },
    ]);
    expect(dataset.household_members.map((m) => [m.householdId, m.idNumber, m.relationshipToHead, m.fromDate])).toEqual([
      ['GEN-000001', '100000001', 'CHILD', today],
      ['GEN-000001', '100000002', 'HEAD', today],
      ['GEN-000002', '100000003', 'HEAD', today],
    ]);
    expect(report.notes['persons: no address, so no household generated']).toBe(1);
    expect(report.notes['persons: deceased, so no household membership generated']).toBe(1);
  });

  it('strips the address helper fields from persons', () => {
    const { dataset } = buildDataset([raw('persons', people)], mapping, { today });
    expect(Object.keys(dataset.persons[0])).not.toContain('villageCode');
    expect(Object.keys(dataset.persons[0])).not.toContain('relationshipToHead');
  });

  it('warns when the data has no gazetteer', () => {
    const { report } = buildDataset([raw('persons', people)], mapping, { today });
    expect(report.warnings[0]).toMatch(/No gazetteer rows/);
  });
});
