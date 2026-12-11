// Move-out and move-in. Each runs in one SQLite transaction (rule 8) and once per requestId (rule 7).
import { ApiError, isDate, isIdNumber, isNonEmptyString } from './http.js';
import { activeMembers, activeMembership, findHousehold, findLivingPerson, idCardWarnings } from './registry.js';

const TENURES = ['OWNER', 'RENTER'];
const JOIN_RELATIONSHIPS = ['SPOUSE', 'CHILD', 'RELATIVE', 'OTHER'];

export function moveOut(db, body) {
  const { requestId, idNumber, fromHouseholdId, date, newHeadIdNumber } = body;
  requireCommon(requestId, idNumber, date);
  if (!isNonEmptyString(fromHouseholdId)) throw new ApiError(422, 'fromHouseholdId is required');
  if (newHeadIdNumber != null && !isIdNumber(newHeadIdNumber)) {
    throw new ApiError(422, 'newHeadIdNumber must be a 9-digit string');
  }

  return once(db, 'move-out', requestId, () => {
    findLivingPerson(db, idNumber);
    const household = findHousehold(db, fromHouseholdId);
    const members = activeMembers(db, fromHouseholdId);
    const membership = members.find((m) => m.idNumber === idNumber);
    if (!membership) throw new ApiError(400, `${idNumber} is not an active member of household ${fromHouseholdId}`);
    const others = members.filter((m) => m.idNumber !== idNumber);

    // Rule 4: a head leaving others behind must name the next head.
    let newHead = null;
    if (membership.relationshipToHead === 'HEAD' && others.length > 0) {
      if (!newHeadIdNumber) throw new ApiError(422, 'The household head is moving out: newHeadIdNumber is required');
      newHead = others.find((m) => m.idNumber === newHeadIdNumber);
      if (!newHead) {
        throw new ApiError(422, `newHeadIdNumber ${newHeadIdNumber} is not another active member of ${fromHouseholdId}`);
      }
    }

    // Rule 6: end memberships with toDate, never delete. The new head gets a fresh HEAD row.
    const end = db.prepare('UPDATE household_members SET toDate = ? WHERE id = ?');
    end.run(date, membership.id);
    if (newHead) {
      end.run(date, newHead.id);
      addMember(db, fromHouseholdId, newHead.idNumber, 'HEAD', date);
    }

    // Rule 5: last member out closes the household.
    let householdStatus = household.status;
    if (others.length === 0) {
      db.prepare("UPDATE households SET status = 'CLOSED' WHERE householdId = ?").run(fromHouseholdId);
      householdStatus = 'CLOSED';
    }

    return {
      requestId,
      idNumber,
      householdId: fromHouseholdId,
      toDate: date,
      newHeadIdNumber: newHead?.idNumber ?? null,
      householdStatus,
      warnings: idCardWarnings(db, idNumber),
    };
  });
}

// With householdId: join that household (address fields are taken from it).
// Without: create a household at the given address with the person as HEAD.
export function moveIn(db, body) {
  const { requestId, idNumber, villageCode, houseNo, street, tenure, date, householdId, relationshipToHead } = body;
  requireCommon(requestId, idNumber, date);

  const joining = householdId != null;
  if (joining) {
    if (!isNonEmptyString(householdId)) throw new ApiError(422, 'householdId must be a non-empty string');
    if (relationshipToHead != null && !JOIN_RELATIONSHIPS.includes(relationshipToHead)) {
      throw new ApiError(422, `relationshipToHead must be one of ${JOIN_RELATIONSHIPS.join(', ')}`);
    }
  } else {
    const village = db.prepare("SELECT 1 FROM gazetteer WHERE code = ? AND level = 'VILLAGE'").get(villageCode);
    if (!village) throw new ApiError(422, 'villageCode must be a village code from the gazetteer');
    if (!TENURES.includes(tenure)) throw new ApiError(422, `tenure must be one of ${TENURES.join(', ')}`);
    for (const [name, value] of Object.entries({ houseNo, street })) {
      if (value != null && typeof value !== 'string') throw new ApiError(422, `${name} must be a string`);
    }
  }

  return once(db, 'move-in', requestId, () => {
    findLivingPerson(db, idNumber);

    // Rule 1: one active residence per person.
    const current = activeMembership(db, idNumber);
    if (current) {
      throw new ApiError(409, `${idNumber} already has an active residence in household ${current.householdId}`);
    }

    let household;
    let relationship;
    if (joining) {
      household = findHousehold(db, householdId);
      if (household.status !== 'ACTIVE') throw new ApiError(422, `Household ${householdId} is closed`);
      relationship = relationshipToHead ?? 'OTHER';
    } else {
      household = {
        householdId: nextHouseholdId(db),
        residenceBookNo: nextResidenceBookNo(db, villageCode),
        villageCode,
        houseNo: houseNo ?? null,
        street: street ?? null,
        tenure,
      };
      db.prepare(
        `INSERT INTO households (householdId, residenceBookNo, villageCode, houseNo, street, tenure)
         VALUES (@householdId, @residenceBookNo, @villageCode, @houseNo, @street, @tenure)`,
      ).run(household);
      relationship = 'HEAD';
    }
    addMember(db, household.householdId, idNumber, relationship, date);

    return {
      requestId,
      idNumber,
      householdId: household.householdId,
      householdCreated: !joining,
      residenceBookNo: household.residenceBookNo ?? null,
      villageCode: household.villageCode,
      relationshipToHead: relationship,
      fromDate: date,
      warnings: idCardWarnings(db, idNumber),
    };
  });
}

function requireCommon(requestId, idNumber, date) {
  if (!isNonEmptyString(requestId)) throw new ApiError(422, 'requestId is required');
  if (!isIdNumber(idNumber)) throw new ApiError(422, 'idNumber must be a 9-digit string');
  if (!isDate(date)) throw new ApiError(422, 'date must be a real date in yyyy-MM-dd format');
}

// Runs `work` in a transaction, once per requestId. A repeat returns the stored result.
// Only successful results are stored: a failed request changed nothing and can be retried.
function once(db, action, requestId, work) {
  const run = db.transaction(() => {
    const done = db.prepare('SELECT action, result FROM processed_requests WHERE requestId = ?').get(requestId);
    if (done) {
      if (done.action !== action) throw new ApiError(422, `requestId ${requestId} was already used for ${done.action}`);
      return JSON.parse(done.result);
    }
    const result = work();
    db.prepare('INSERT INTO processed_requests (requestId, action, result) VALUES (?, ?, ?)').run(
      requestId,
      action,
      JSON.stringify(result),
    );
    return result;
  });
  return run.immediate();
}

function addMember(db, householdId, idNumber, relationshipToHead, fromDate) {
  db.prepare(
    'INSERT INTO household_members (householdId, idNumber, relationshipToHead, fromDate) VALUES (?, ?, ?, ?)',
  ).run(householdId, idNumber, relationshipToHead, fromDate);
}

// RB-{district}-{number}: the number the commune prints on the new household's residence book,
// continuing the district's highest number. The registry assigns it, so the paper book is a copy
// of the record, not the other way round.
function nextResidenceBookNo(db, villageCode) {
  const prefix = `RB-${villageCode.slice(0, 4)}-`;
  const numbers = db
    .prepare('SELECT residenceBookNo FROM households WHERE residenceBookNo LIKE ?')
    .all(`${prefix}%`)
    .map((row) => Number(row.residenceBookNo.slice(prefix.length)))
    .filter(Number.isInteger);
  return `${prefix}${String(Math.max(0, ...numbers) + 1).padStart(6, '0')}`;
}

// HH-000004 style. Skips ids already taken (imported data may use its own numbering).
function nextHouseholdId(db) {
  const exists = db.prepare('SELECT 1 FROM households WHERE householdId = ?');
  let n = db.prepare('SELECT COUNT(*) AS n FROM households').get().n + 1;
  while (exists.get(`HH-${String(n).padStart(6, '0')}`)) n += 1;
  return `HH-${String(n).padStart(6, '0')}`;
}
