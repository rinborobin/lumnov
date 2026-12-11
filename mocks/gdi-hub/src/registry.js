// Read-side lookups shared by the routes and the residence actions.
import { ApiError, isIdNumber } from './http.js';

// Person by idNumber: 422 if malformed, 400 if unknown.
export function findPerson(db, idNumber) {
  if (!isIdNumber(idNumber)) throw new ApiError(422, 'idNumber must be a 9-digit string');
  const person = db.prepare('SELECT * FROM persons WHERE idNumber = ?').get(idNumber);
  if (!person) throw new ApiError(400, `Person ${idNumber} not found`);
  return person;
}

// Same as findPerson, plus 423 if the person is deceased. Used before acting on someone.
export function findLivingPerson(db, idNumber) {
  const person = findPerson(db, idNumber);
  if (person.status === 'DECEASED') throw new ApiError(423, `Person ${idNumber} is deceased`);
  return person;
}

export function findHousehold(db, householdId) {
  const household = db.prepare('SELECT * FROM households WHERE householdId = ?').get(householdId);
  if (!household) throw new ApiError(400, `Household ${householdId} not found`);
  return household;
}

export function activeMembership(db, idNumber) {
  return db.prepare('SELECT * FROM household_members WHERE idNumber = ? AND toDate IS NULL').get(idNumber);
}

// Active members with names, head first.
export function activeMembers(db, householdId) {
  return db
    .prepare(
      `SELECT m.id, m.idNumber, p.lastNameKh, p.firstNameKh, p.lastNameEn, p.firstNameEn,
              m.relationshipToHead, m.fromDate
         FROM household_members m JOIN persons p ON p.idNumber = m.idNumber
        WHERE m.householdId = ? AND m.toDate IS NULL
        ORDER BY m.relationshipToHead <> 'HEAD', m.fromDate, m.id`,
    )
    .all(householdId);
}

export function latestIdCard(db, idNumber) {
  return db
    .prepare(
      `SELECT idNumber, issuedDate, expiredDate, status FROM id_cards
        WHERE idNumber = ? ORDER BY issuedDate DESC LIMIT 1`,
    )
    .get(idNumber);
}

// Rule 3: a problem ID card is reported but never blocks the request.
export function idCardWarnings(db, idNumber) {
  const card = latestIdCard(db, idNumber);
  if (card?.status === 'EXPIRED') {
    return [{ code: 'ID_CARD_EXPIRED', message: `ID card expired on ${card.expiredDate}` }];
  }
  if (card?.status === 'LOST') {
    return [{ code: 'ID_CARD_LOST', message: 'ID card is reported lost' }];
  }
  return [];
}

export function householdView(household) {
  return { ...household, generated: Boolean(household.generated) };
}
