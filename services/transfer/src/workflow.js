// The move application, from consent to the updated registry.
//
//   DRAFT ──submit──▶ SUBMITTED ──approve──▶ APPROVED ──▶ COMPLETED
//     │                  │                      │
//     │                  ├──reject──▶ REJECTED  └──▶ FAILED ──retry──▶ APPROVED
//     └──cancel──────────┴──cancel──▶ CANCELLED
//
// Consent is active while the application is open and closes with it, so CamDX refuses any
// further registry access under this application id.
import { findOfficer } from './demo.js';
import { GdiError } from './gateway-client.js';
import { ApiError, isIdNumber, isNonEmptyString } from './http.js';

const OPEN = ['DRAFT', 'SUBMITTED', 'APPROVED', 'FAILED'];
const KYC_FIELDS = ['firstNameKh', 'lastNameKh', 'firstNameEn', 'lastNameEn', 'gender', 'dob'];
const TENURES = ['OWNER', 'RENTER'];

const now = () => new Date().toISOString();
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' });
const parse = (text) => (text == null ? null : JSON.parse(text));

export function createWorkflow(db, gdi) {
  const gazetteerCache = new Map(); // reference data: parent code → children

  // ---------- storage helpers ----------

  function load(id) {
    const row = db.prepare('SELECT * FROM applications WHERE id = ?').get(id);
    if (!row) throw new ApiError(400, `Application ${id} not found`);
    return row;
  }

  function view(row) {
    return {
      id: row.id,
      idNumber: row.idNumber,
      status: row.status,
      citizen: parse(row.citizen),
      consent: { active: Boolean(row.consentActive), givenAt: row.consentGivenAt, closedAt: row.consentClosedAt },
      identity: parse(row.identity),
      origin: parse(row.origin),
      destination: parse(row.destination),
      destinationCommune: row.destinationCommune,
      newHeadIdNumber: row.newHeadIdNumber,
      moveOut: parse(row.moveOut),
      moveIn: parse(row.moveIn),
      warnings: parse(row.warnings),
      error: parse(row.error),
      reason: row.reason,
      decidedBy: row.decidedBy,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  function get(id) {
    const row = load(id);
    const events = db.prepare('SELECT at, actor, type, detail FROM events WHERE applicationId = ? ORDER BY id').all(id);
    const books = db.prepare('SELECT * FROM book_tasks WHERE applicationId = ? ORDER BY id').all(id).map(taskView);
    return { ...view(row), events, books, timeline: timeline(row, events, books) };
  }

  // When each milestone happened, for "how long did it take".
  function timeline(row, events, books) {
    const at = (type) => events.find((e) => e.type === type)?.at ?? null;
    const newBook = books.find((b) => b.kind === 'ISSUE_NEW');
    return {
      started: row.createdAt,
      submitted: at('SUBMITTED'),
      approved: at('APPROVED'),
      registered: row.status === 'COMPLETED' ? at('COMPLETED') : null,
      bookReady: newBook?.readyAt ?? null,
      bookCollected: newBook?.doneAt ?? null,
    };
  }

  function update(id, fields) {
    const values = { ...fields, updatedAt: now() };
    const sets = Object.keys(values).map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE applications SET ${sets} WHERE id = @id`).run({ ...values, id });
  }

  function event(id, actor, type, detail = null) {
    db.prepare('INSERT INTO events (applicationId, at, actor, type, detail) VALUES (?, ?, ?, ?, ?)').run(id, now(), actor, type, detail);
  }

  function nextId() {
    const exists = db.prepare('SELECT 1 FROM applications WHERE id = ?');
    let n = db.prepare('SELECT COUNT(*) AS n FROM applications').get().n + 1;
    while (exists.get(`MV-${String(n).padStart(4, '0')}`)) n += 1;
    return `MV-${String(n).padStart(4, '0')}`;
  }

  function requireStatus(row, allowed) {
    if (!allowed.includes(row.status)) {
      throw new ApiError(422, `Application ${row.id} is ${row.status}; this needs ${allowed.join(' or ')}`);
    }
  }

  function requireOfficer(row, officerId) {
    const officer = findOfficer(officerId);
    if (!officer) throw new ApiError(403, 'Not a commune officer');
    if (row.destinationCommune !== officer.commune) {
      throw new ApiError(403, `Only the destination commune (${row.destinationCommune}) can decide on ${row.id}`);
    }
    return officer;
  }

  // Ends the application: final status, consent closed.
  function close(id, status, actor, reason) {
    update(id, { status, reason, consentActive: 0, consentClosedAt: now() });
    event(id, actor, status, reason);
    event(id, 'system', 'CONSENT_CLOSED', 'No further registry access under this application');
    return get(id);
  }

  // ---------- gazetteer (through CamDX, cached) ----------

  async function gazetteer(parent, requestId) {
    const key = parent ?? '';
    if (!gazetteerCache.has(key)) {
      const path = parent ? `/gazetteer?parent=${encodeURIComponent(parent)}` : '/gazetteer';
      gazetteerCache.set(key, await gdi.get(path, { requestId }));
    }
    return gazetteerCache.get(key);
  }

  // '12040102' → { villageCode, province, district, commune, village } with Khmer and English names,
  // or null if a level is missing from the gazetteer.
  async function addressOf(villageCode, requestId) {
    const address = { villageCode };
    let parent;
    for (const length of [2, 4, 6, 8]) {
      const code = villageCode.slice(0, length);
      const row = (await gazetteer(parent, requestId)).find((g) => g.code === code);
      if (!row) return null;
      address[row.level.toLowerCase()] = { code, nameEn: row.nameEn, nameKh: row.nameKh };
      parent = code;
    }
    return address;
  }

  // ---------- citizen ----------

  async function start({ idNumber, kyc, consent } = {}) {
    if (consent !== true) throw new ApiError(422, 'Consent is required: the communes need your registry data to move your residence');
    if (!isIdNumber(idNumber)) throw new ApiError(422, 'idNumber must be a 9-digit string');
    if (!kyc || typeof kyc !== 'object') throw new ApiError(422, 'kyc (the details from sign-in) is required');
    const open = db
      .prepare(`SELECT id FROM applications WHERE idNumber = ? AND status IN (${OPEN.map(() => '?').join(', ')})`)
      .get(idNumber, ...OPEN);
    if (open) throw new ApiError(409, `There is already an open application for this person: ${open.id}`);

    const id = nextId();
    const at = now();
    const citizen = Object.fromEntries(KYC_FIELDS.map((f) => [f, kyc[f] ?? null]));
    db.prepare(
      `INSERT INTO applications (id, idNumber, citizen, status, consentActive, consentGivenAt, createdAt, updatedAt)
       VALUES (?, ?, ?, 'DRAFT', 1, ?, ?, ?)`,
    ).run(id, idNumber, JSON.stringify(citizen), at, at, at);
    event(id, 'citizen', 'CONSENT_GIVEN', 'Share my GDI registry data with the old and new commune until this application closes');

    try {
      const identity = await gdi.post('/persons/verify', { idNumber, ...citizen }, { requestId: id });
      update(id, { identity: JSON.stringify(identity) });
      if (identity.score < 1) {
        return close(id, 'REJECTED', 'system', `Details do not match the GDI registry: ${identity.incorrectFields.join(', ')}`);
      }
      event(id, 'system', 'IDENTITY_VERIFIED', 'Sign-in details match the GDI registry');

      const household = await gdi.get(`/persons/${idNumber}/household`, { requestId: id });
      const address = await addressOf(household.villageCode, id).catch(() => null);
      update(id, { origin: JSON.stringify({ ...household, address }) });
      event(id, 'system', 'RESIDENCE_LOADED', `Current household ${household.householdId}`);
    } catch (err) {
      if (!(err instanceof GdiError)) throw err;
      return close(id, 'REJECTED', 'system', `Registry check failed (${err.code}): ${err.message}`);
    }
    return get(id);
  }

  async function submit(id, body = {}) {
    const row = load(id);
    requireStatus(row, ['DRAFT']);
    const { villageCode, houseNo, street, tenure, newHeadIdNumber } = body;
    if (typeof villageCode !== 'string' || !/^\d{8}$/.test(villageCode)) {
      throw new ApiError(422, 'villageCode must be an 8-digit village code');
    }
    if (!TENURES.includes(tenure)) throw new ApiError(422, `tenure must be one of ${TENURES.join(', ')}`);
    for (const [name, value] of Object.entries({ houseNo, street })) {
      if (value != null && (typeof value !== 'string' || value.length > 100)) {
        throw new ApiError(422, `${name} must be text up to 100 characters`);
      }
    }

    // A head leaving others behind names the next head (GDI rule 4), checked here so the
    // officer never approves something the registry will refuse.
    const origin = parse(row.origin);
    const others = origin.members.filter((m) => m.idNumber !== row.idNumber);
    let newHead = null;
    if (origin.relationshipToHead === 'HEAD' && others.length > 0) {
      newHead = others.find((m) => m.idNumber === newHeadIdNumber);
      if (!newHead) throw new ApiError(422, 'You are the head of your household: choose who becomes the new head');
    }

    const address = await addressOf(villageCode, id);
    if (!address) throw new ApiError(422, `Village ${villageCode} is not in the gazetteer`);
    const destination = { villageCode, houseNo: houseNo?.trim() || null, street: street?.trim() || null, tenure, address };
    update(id, {
      status: 'SUBMITTED',
      destination: JSON.stringify(destination),
      destinationCommune: villageCode.slice(0, 6),
      newHeadIdNumber: newHead?.idNumber ?? null,
    });
    event(id, 'citizen', 'SUBMITTED', `To ${address.village.nameEn}, ${address.commune.nameEn}, ${address.district.nameEn}`);
    if (newHead) {
      event(id, 'citizen', 'NEW_HEAD_CHOSEN', `${newHead.firstNameEn} ${newHead.lastNameEn} becomes head of ${origin.householdId}`);
    }
    return get(id);
  }

  function cancel(id) {
    requireStatus(load(id), ['DRAFT', 'SUBMITTED']);
    return close(id, 'CANCELLED', 'citizen', 'Withdrawn by the citizen');
  }

  // ---------- officer (destination commune) ----------

  async function approve(id, { officerId } = {}) {
    const row = load(id);
    const officer = requireOfficer(row, officerId);
    requireStatus(row, ['SUBMITTED']);
    update(id, { status: 'APPROVED', decidedBy: officer.name }); // before any await: a double click gets 422
    event(id, officer.name, 'APPROVED', `${officer.communeEn} commune office`);
    return execute(id);
  }

  function reject(id, { officerId, reason } = {}) {
    const row = load(id);
    const officer = requireOfficer(row, officerId);
    requireStatus(row, ['SUBMITTED']);
    if (!isNonEmptyString(reason)) throw new ApiError(422, 'A reason is required to reject');
    update(id, { decidedBy: officer.name });
    return close(id, 'REJECTED', officer.name, reason.trim());
  }

  async function retry(id, { officerId } = {}) {
    const row = load(id);
    const officer = requireOfficer(row, officerId);
    requireStatus(row, ['FAILED']);
    update(id, { status: 'APPROVED', error: null });
    event(id, officer.name, 'RETRY', 'Run the remaining registry steps again');
    return execute(id);
  }

  // Move-out, then move-in. Each GDI request id is fixed per step, so a retry after a
  // partial failure replays the finished step instead of doing it twice (GDI rule 7).
  async function execute(id) {
    const app = view(load(id));
    const date = today();
    let step = 'move-out';
    try {
      if (!app.moveOut) {
        const result = await gdi.post(
          '/residence/move-out',
          {
            requestId: `${id}-OUT`,
            idNumber: app.idNumber,
            fromHouseholdId: app.origin.householdId,
            date,
            newHeadIdNumber: app.newHeadIdNumber ?? undefined,
          },
          { requestId: id },
        );
        app.warnings = mergeWarnings(app.warnings, result.warnings);
        update(id, { moveOut: JSON.stringify(result), warnings: JSON.stringify(app.warnings) });
        const closed = result.householdStatus === 'CLOSED' ? ', household closed (last member left)' : '';
        const head = result.newHeadIdNumber ? `, new head ${result.newHeadIdNumber}` : '';
        event(id, 'system', 'MOVED_OUT', `Left household ${result.householdId}${closed}${head}`);
      }

      step = 'move-in';
      if (!app.moveIn) {
        const d = app.destination;
        const result = await gdi.post(
          '/residence/move-in',
          {
            requestId: `${id}-IN`,
            idNumber: app.idNumber,
            villageCode: d.villageCode,
            houseNo: d.houseNo,
            street: d.street,
            tenure: d.tenure,
            date,
          },
          { requestId: id },
        );
        app.warnings = mergeWarnings(app.warnings, result.warnings);
        update(id, { moveIn: JSON.stringify(result), warnings: JSON.stringify(app.warnings) });
        event(id, 'system', 'MOVED_IN', `Registered in new household ${result.householdId}, ${d.address.village.nameEn}`);
      }
      queueBookWork(view(load(id)));
    } catch (err) {
      if (!(err instanceof GdiError)) throw err;
      update(id, { status: 'FAILED', error: JSON.stringify({ step, code: err.code, message: err.message }) });
      event(id, 'system', 'FAILED', `${step}: ${err.message} (${err.code})`);
      return get(id);
    }
    return close(id, 'COMPLETED', 'system', 'Residence updated in the GDI registry');
  }

  // ---------- residence books (paper follows the registry) ----------

  // The registry is already updated; the paper books catch up without the mover going back.
  // Needs no registry access: everything comes from the application (consent is closing anyway).
  function queueBookWork(app) {
    if (db.prepare('SELECT 1 FROM book_tasks WHERE applicationId = ?').get(app.id)) return; // retry: already queued
    const insert = db.prepare(
      `INSERT INTO book_tasks (applicationId, commune, kind, householdId, residenceBookNo, status, details, createdAt)
       VALUES (@applicationId, @commune, @kind, @householdId, @residenceBookNo, 'OPEN', @details, @createdAt)`,
    );
    const createdAt = now();
    insert.run({
      applicationId: app.id,
      commune: app.destinationCommune,
      kind: 'ISSUE_NEW',
      householdId: app.moveIn.householdId,
      residenceBookNo: app.moveIn.residenceBookNo,
      details: JSON.stringify({ citizen: app.citizen, address: app.destination.address, newHead: null }),
      createdAt,
    });

    const newHead = app.origin.members.find((m) => m.idNumber === app.moveOut.newHeadIdNumber) ?? null;
    let oldBookKind = 'REMOVE_MEMBER';
    if (app.moveOut.householdStatus === 'CLOSED') oldBookKind = 'CANCEL_BOOK';
    else if (newHead) oldBookKind = 'REISSUE_NEW_HEAD';
    insert.run({
      applicationId: app.id,
      commune: app.origin.villageCode.slice(0, 6),
      kind: oldBookKind,
      householdId: app.origin.householdId,
      residenceBookNo: app.origin.residenceBookNo,
      details: JSON.stringify({ citizen: app.citizen, address: app.origin.address, newHead }),
      createdAt,
    });
    const oldOffice = app.origin.address?.commune.nameEn ?? app.origin.villageCode.slice(0, 6);
    event(
      app.id,
      'system',
      'BOOKS_QUEUED',
      `New book ${app.moveIn.residenceBookNo} to print at ${app.destination.address.commune.nameEn}; old book ${app.origin.residenceBookNo} to ${BOOK_ACTION[oldBookKind]} at ${oldOffice}`,
    );
  }

  function loadTask(id) {
    const row = db.prepare('SELECT * FROM book_tasks WHERE id = ?').get(Number(id));
    if (!row) throw new ApiError(400, `Book task ${id} not found`);
    return row;
  }

  function requireTaskOfficer(task, officerId) {
    const officer = findOfficer(officerId);
    if (!officer) throw new ApiError(403, 'Not a commune officer');
    if (officer.commune !== task.commune) throw new ApiError(403, `This book is handled by commune ${task.commune}`);
    return officer;
  }

  function bookTasks(commune) {
    if (typeof commune !== 'string' || !/^\d{6}$/.test(commune)) throw new ApiError(422, 'commune must be a 6-digit code');
    return db
      .prepare(
        `SELECT * FROM book_tasks WHERE commune = ?
          ORDER BY CASE status WHEN 'OPEN' THEN 0 WHEN 'READY' THEN 1 ELSE 2 END, id DESC`,
      )
      .all(commune)
      .map(taskView);
  }

  // A new or reissued book is printed: ready to collect.
  function markPrinted(id, { officerId } = {}) {
    const task = loadTask(id);
    const officer = requireTaskOfficer(task, officerId);
    if (!PRINTED.includes(task.kind)) throw new ApiError(422, 'This book is updated by hand, not printed: mark it done when the family brings it');
    if (task.status !== 'OPEN') throw new ApiError(422, `Book ${task.residenceBookNo} is already ${task.status === 'READY' ? 'printed' : 'done'}`);
    db.prepare("UPDATE book_tasks SET status = 'READY', readyAt = ? WHERE id = ?").run(now(), task.id);
    const detail =
      task.kind === 'ISSUE_NEW'
        ? `New residence book ${task.residenceBookNo} ready to collect at the ${officer.communeEn} office`
        : `Reissued book ${task.residenceBookNo} ready for the family to collect`;
    event(task.applicationId, officer.name, 'BOOK_PRINTED', detail);
    return taskView(loadTask(id));
  }

  // Collected (printed books) or updated by hand (old household's book).
  function markDone(id, { officerId } = {}) {
    const task = loadTask(id);
    const officer = requireTaskOfficer(task, officerId);
    const expected = PRINTED.includes(task.kind) ? 'READY' : 'OPEN';
    if (task.status !== expected) {
      throw new ApiError(422, task.status === 'OPEN' ? 'Mark the book printed first' : `Book ${task.residenceBookNo} is already done`);
    }
    db.prepare("UPDATE book_tasks SET status = 'DONE', doneAt = ?, doneBy = ? WHERE id = ?").run(now(), officer.name, task.id);
    const { citizen } = parse(task.details);
    const detail = {
      ISSUE_NEW: `Citizen collected residence book ${task.residenceBookNo}`,
      REISSUE_NEW_HEAD: `Family collected reissued book ${task.residenceBookNo}`,
      REMOVE_MEMBER: `Old household book ${task.residenceBookNo} updated: ${citizen.lastNameEn} ${citizen.firstNameEn} removed`,
      CANCEL_BOOK: `Old book ${task.residenceBookNo} cancelled`,
    }[task.kind];
    event(task.applicationId, officer.name, 'BOOK_DONE', detail);
    return taskView(loadTask(id));
  }

  // ---------- lists and lookups ----------

  function list({ idNumber, commune } = {}) {
    let rows;
    if (idNumber) {
      rows = db.prepare('SELECT * FROM applications WHERE idNumber = ? ORDER BY createdAt DESC, id DESC').all(idNumber);
    } else if (commune) {
      rows = db
        .prepare("SELECT * FROM applications WHERE destinationCommune = ? AND status <> 'DRAFT' ORDER BY createdAt DESC, id DESC")
        .all(commune);
    } else {
      throw new ApiError(422, 'Give idNumber (citizen) or commune (officer)');
    }
    return rows.map(view);
  }

  // For the gateway's consent check (CONSENT_CHECK_URL).
  function consent(requestId) {
    const row = db.prepare('SELECT consentActive FROM applications WHERE id = ?').get(requestId);
    if (!row) throw new ApiError(400, `No application ${requestId}`);
    return { requestId, active: Boolean(row.consentActive) };
  }

  async function gazetteerFor(applicationId, parent) {
    load(applicationId);
    return gazetteer(parent || undefined, applicationId);
  }

  return {
    start,
    submit,
    cancel,
    approve,
    reject,
    retry,
    get,
    list,
    consent,
    gazetteerFor,
    load,
    bookTasks,
    markPrinted,
    markDone,
    clearCache: () => gazetteerCache.clear(),
  };
}

const PRINTED = ['ISSUE_NEW', 'REISSUE_NEW_HEAD'];
const BOOK_ACTION = { REMOVE_MEMBER: 'update', REISSUE_NEW_HEAD: 'reissue', CANCEL_BOOK: 'cancel' };

function taskView(row) {
  return {
    id: row.id,
    applicationId: row.applicationId,
    commune: row.commune,
    kind: row.kind,
    householdId: row.householdId,
    residenceBookNo: row.residenceBookNo,
    status: row.status,
    createdAt: row.createdAt,
    readyAt: row.readyAt,
    doneAt: row.doneAt,
    doneBy: row.doneBy,
    ...parse(row.details),
  };
}

function mergeWarnings(current, incoming = []) {
  const codes = new Set(current.map((w) => w.code));
  return [...current, ...incoming.filter((w) => !codes.has(w.code))];
}
