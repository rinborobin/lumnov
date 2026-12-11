// Turns raw tables (their names, their fields, their formats) into a dataset in our schema,
// ready for gdi-hub's POST /admin/import. Everything Day-1-specific lives in mapping.json.

export const TABLE_FIELDS = {
  gazetteer: ['code', 'level', 'nameKh', 'nameEn', 'parentCode'],
  persons: [
    'idNumber', 'kidc', 'firstNameKh', 'lastNameKh', 'firstNameEn', 'lastNameEn',
    'gender', 'dob', 'birthVillageCode', 'maritalStatus', 'status',
  ],
  id_cards: ['idNumber', 'issuedDate', 'expiredDate', 'status'],
  civil_records: ['recordNo', 'type', 'personIdNumber', 'spouseIdNumber', 'eventDate', 'villageCode'],
  households: ['householdId', 'residenceBookNo', 'villageCode', 'houseNo', 'street', 'tenure', 'status', 'generated'],
  household_members: ['householdId', 'idNumber', 'relationshipToHead', 'fromDate', 'toDate'],
};

// Person fields that only exist to generate households when the data has none.
export const PERSON_ADDRESS_FIELDS = ['villageCode', 'houseNo', 'street', 'tenure', 'relationshipToHead', 'fromDate'];

const REQUIRED = {
  gazetteer: ['code', 'level', 'nameKh', 'nameEn'],
  persons: ['idNumber', 'firstNameKh', 'lastNameKh', 'firstNameEn', 'lastNameEn', 'gender', 'dob'],
  id_cards: ['idNumber', 'issuedDate', 'expiredDate', 'status'],
  civil_records: ['recordNo', 'type', 'personIdNumber', 'eventDate'],
  households: ['householdId', 'villageCode'],
  household_members: ['householdId', 'idNumber', 'relationshipToHead', 'fromDate'],
};

const ID_FIELDS = new Set(['idNumber', 'personIdNumber', 'spouseIdNumber']);
const CODE_FIELDS = new Set(['code', 'parentCode', 'villageCode', 'birthVillageCode']);
const DATE_FIELDS = new Set(['dob', 'issuedDate', 'expiredDate', 'eventDate', 'fromDate', 'toDate']);
const UPPER_FIELDS = new Set([
  'firstNameEn', 'lastNameEn', 'gender', 'maritalStatus', 'status', 'level', 'type', 'tenure', 'relationshipToHead',
]);

/**
 * rawTables: [{ name, rows, locate(i) }] where name is their table or file name.
 * Returns { dataset, sources, report }: sources[table][i] says where dataset[table][i] came from.
 */
export function buildDataset(rawTables, mapping, { today }) {
  const report = { read: {}, skipped: [], ignoredColumns: {}, ignoredTables: [], notes: {}, warnings: [], generatedHouseholds: 0 };
  const note = (text) => (report.notes[text] = (report.notes[text] ?? 0) + 1);
  const dataset = {};
  const sources = {};
  const aliases = mapping._tables ?? {};
  const valueMaps = mapping._values ?? {};

  for (const raw of rawTables) {
    const table = aliases[raw.name] ?? raw.name;
    if (!TABLE_FIELDS[table]) {
      report.ignoredTables.push(raw.name);
      continue;
    }
    const fieldMap = mapping[table] ?? identityMap(table);
    dataset[table] ??= [];
    sources[table] ??= [];
    report.read[table] = (report.read[table] ?? 0) + raw.rows.length;

    const ignored = new Set(report.ignoredColumns[table] ?? []);
    raw.rows.forEach((row, i) => {
      const mapped = {};
      for (const [column, value] of Object.entries(row)) {
        if (!Object.hasOwn(fieldMap, column)) {
          ignored.add(column);
          continue;
        }
        const field = fieldMap[column];
        mapped[field] = normalizeValue(table, field, value, valueMaps, note);
      }
      const problem = validate(table, mapped);
      if (problem) {
        report.skipped.push({ table, source: raw.locate(i), reason: problem });
      } else {
        dataset[table].push(mapped);
        sources[table].push(raw.locate(i));
      }
    });
    if (ignored.size) report.ignoredColumns[table] = [...ignored];
  }

  generateHouseholds(dataset, sources, report, today, note);
  if (dataset.persons) {
    dataset.persons = dataset.persons.map((person) => {
      const copy = { ...person };
      PERSON_ADDRESS_FIELDS.forEach((f) => delete copy[f]);
      return copy;
    });
  }
  checkGazetteer(dataset, report);
  return { dataset, sources, report };
}

function identityMap(table) {
  const fields = table === 'persons' ? [...TABLE_FIELDS.persons, ...PERSON_ADDRESS_FIELDS] : TABLE_FIELDS[table];
  return Object.fromEntries(fields.map((f) => [f, f]));
}

function normalizeValue(table, field, value, valueMaps, note) {
  if (value === undefined || value === null) return null;
  let v = typeof value === 'string' ? value.trim() : value;
  if (v === '') return null;

  const map = valueMaps[`${table}.${field}`];
  if (map && Object.hasOwn(map, String(v))) v = map[String(v)];

  if (ID_FIELDS.has(field)) {
    v = String(v);
    if (/^\d{1,8}$/.test(v)) {
      v = v.padStart(9, '0');
      note(`${field}: put back leading zeros (spreadsheets drop them)`);
    }
  } else if (CODE_FIELDS.has(field)) {
    v = String(v);
    if (/^\d+$/.test(v) && v.length % 2 === 1) {
      v = `0${v}`;
      note(`${field}: put back a leading zero (codes have 2, 4, 6 or 8 digits)`);
    }
  } else if (DATE_FIELDS.has(field)) {
    const iso = toIsoDate(v, note);
    if (isDate(iso)) v = iso; // otherwise left as in their file, so the skip reason quotes it
  } else if (field === 'generated') {
    v = v === true || v === 1 || String(v).toLowerCase() === 'true';
  } else if (UPPER_FIELDS.has(field) && typeof v === 'string') {
    v = v.toUpperCase();
  }
  return v;
}

function toIsoDate(value, note) {
  if (typeof value === 'number') {
    // Excel serial day number (days since 1899-12-30).
    note('dates: converted Excel day numbers');
    return new Date(Date.UTC(1899, 11, 30) + value * 86_400_000).toISOString().slice(0, 10);
  }
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  let m = s.match(/^(\d{4}-\d{2}-\d{2})[T ]/);
  if (m) {
    note('dates: kept the date part of date-times');
    return m[1];
  }
  m = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    note('dates: read d/m/yyyy as day first');
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

function isDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function validate(table, row) {
  const missing = REQUIRED[table].filter((f) => row[f] == null);
  if (missing.length) return `missing ${missing.join(', ')}`;
  for (const f of ID_FIELDS) {
    if (row[f] != null && !/^\d{9}$/.test(row[f])) return `${f} must be 9 digits (got "${row[f]}")`;
  }
  for (const f of DATE_FIELDS) {
    if (row[f] != null && !isDate(row[f])) return `${f} is not a date we can read (got "${row[f]}")`;
  }
  return null;
}

// Persons with an address but no households in the data: one household per distinct address.
function generateHouseholds(dataset, sources, report, today, note) {
  if (dataset.households?.length || !dataset.persons?.some((p) => p.villageCode)) return;

  const groups = new Map();
  for (const person of dataset.persons) {
    if (!person.villageCode) {
      note('persons: no address, so no household generated');
      continue;
    }
    if (person.status === 'DECEASED') {
      note('persons: deceased, so no household membership generated');
      continue;
    }
    const key = [person.villageCode, person.houseNo ?? '', person.street ?? ''].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(person);
  }

  dataset.households = [];
  dataset.household_members ??= [];
  sources.households = [];
  sources.household_members ??= [];
  let n = 0;
  for (const people of groups.values()) {
    n += 1;
    const householdId = `GEN-${String(n).padStart(6, '0')}`;
    const head = people.find((p) => p.relationshipToHead === 'HEAD') ?? people[0];
    dataset.households.push({
      householdId,
      villageCode: head.villageCode,
      houseNo: head.houseNo ?? null,
      street: head.street ?? null,
      tenure: head.tenure ?? null,
      status: 'ACTIVE',
      generated: true,
    });
    sources.households.push('generated');
    for (const person of people) {
      const relationship = person === head ? 'HEAD' : person.relationshipToHead && person.relationshipToHead !== 'HEAD' ? person.relationshipToHead : 'OTHER';
      dataset.household_members.push({
        householdId,
        idNumber: person.idNumber,
        relationshipToHead: relationship,
        fromDate: person.fromDate ?? today,
        toDate: null,
      });
      sources.household_members.push('generated');
    }
  }
  report.generatedHouseholds = n;
}

function checkGazetteer(dataset, report) {
  const known = new Set((dataset.gazetteer ?? []).map((g) => g.code));
  if (known.size === 0) {
    report.warnings.push('No gazetteer rows: every move-in will be rejected (village codes cannot be checked).');
    return;
  }
  const missing = new Map();
  const check = (code) => code && !known.has(code) && missing.set(code, (missing.get(code) ?? 0) + 1);
  (dataset.households ?? []).forEach((h) => check(h.villageCode));
  (dataset.persons ?? []).forEach((p) => check(p.birthVillageCode));
  if (missing.size) {
    const list = [...missing].slice(0, 10).map(([code, count]) => `${code} (${count})`).join(', ');
    report.warnings.push(`${missing.size} village codes are not in the gazetteer: ${list}${missing.size > 10 ? ', …' : ''}`);
  }
}
