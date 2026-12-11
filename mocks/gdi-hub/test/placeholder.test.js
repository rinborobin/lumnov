import { describe, expect, it } from 'vitest';
import { loadDataset, openDb, readPlaceholder } from '../src/db.js';
import { ID } from './helpers.js';

const data = readPlaceholder();
const CODE_LENGTH = { PROVINCE: 2, DISTRICT: 4, COMMUNE: 6, VILLAGE: 8 };

describe('placeholder dataset', () => {
  it('loads into the schema without constraint errors', () => {
    const counts = loadDataset(openDb(':memory:'), data);
    expect(counts.persons).toBe(data.persons.length);
  });

  it('has 8–10 people in 3 households across 3 communes (1 in Prey Veng, 2 in Phnom Penh)', () => {
    expect(data.persons.length).toBeGreaterThanOrEqual(8);
    expect(data.persons.length).toBeLessThanOrEqual(10);
    expect(data.households).toHaveLength(3);
    const communes = new Set(data.households.map((h) => h.villageCode.slice(0, 6)));
    expect(communes.size).toBe(3);
    const provinces = data.households.map((h) => h.villageCode.slice(0, 2)).sort();
    expect(provinces).toEqual(['12', '12', '14']);
  });

  it('has Sophea CHAN living in Prey Veng as CHILD in her parents’ household', () => {
    const sophea = data.persons.find((p) => p.idNumber === ID.SOPHEA);
    expect(sophea).toMatchObject({ firstNameEn: 'SOPHEA', lastNameEn: 'CHAN' });
    const membership = data.household_members.find((m) => m.idNumber === ID.SOPHEA && !m.toDate);
    expect(membership.relationshipToHead).toBe('CHILD');
    const household = data.households.find((h) => h.householdId === membership.householdId);
    expect(household.villageCode.startsWith('14')).toBe(true);
  });

  it('has a person with an EXPIRED ID card', () => {
    expect(data.id_cards.some((c) => c.status === 'EXPIRED')).toBe(true);
  });

  it('has a household head who lives alone', () => {
    const active = data.household_members.filter((m) => !m.toDate);
    const alone = data.households.filter((h) => {
      const members = active.filter((m) => m.householdId === h.householdId);
      return members.length === 1 && members[0].relationshipToHead === 'HEAD';
    });
    expect(alone.length).toBeGreaterThanOrEqual(1);
  });

  it('has a gazetteer row for every code used, and codes nest under their parents', () => {
    const codes = new Map(data.gazetteer.map((g) => [g.code, g]));
    const used = [
      ...data.persons.map((p) => p.birthVillageCode),
      ...data.households.map((h) => h.villageCode),
      ...data.civil_records.map((r) => r.villageCode),
    ];
    for (const code of used) expect(codes.has(code), `missing gazetteer code ${code}`).toBe(true);

    for (const g of data.gazetteer) {
      expect(g.code).toHaveLength(CODE_LENGTH[g.level]);
      if (g.level === 'PROVINCE') {
        expect(g.parentCode).toBeNull();
      } else {
        expect(codes.has(g.parentCode), `missing parent of ${g.code}`).toBe(true);
        expect(g.code.startsWith(g.parentCode)).toBe(true);
      }
    }
  });
});
