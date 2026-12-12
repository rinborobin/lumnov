# CLAUDE.md — Lumnov

Lumnov is a CamDX Hackathon 2026 prototype: a citizen who moved to a new commune updates their
residence once, and government systems exchange the records through a CamDX-style gateway — no
paper relocation letter, no trip back to the old commune.

Full product spec: `PROJECT.md`. Build prompts: `PROMPTS.md`. **This file wins if they disagree.**

## Current state (2026-12-08): rehearsal build complete

Every milestone was built once as a pre-hackathon rehearsal: the mocks (gdi-hub, camdx-gateway,
adapter, smoke test), the transfer service and the web app. Read `docs/REHEARSAL-NOTES.md` for the
findings, the Day 1 data procedure and the open decisions, and `docs/DEMO.md` to run the demo.

Next: hackathon Day 1. Load the organizer data through the adapter, then settle the open decisions
in `docs/REHEARSAL-NOTES.md` ("Adjust").

**Out of scope (decided 2026-12-05): IDPoor address updates.** There is no `mocks/idpoor` service,
no `MOP/IDPOOR` provider route and no push of the new address to IDPoor. IDPoor stays only as a
read-only gateway client (see the seed rules).

## Repo structure

```
apps/web/                 # React + Vite: citizen phone, commune office, CamDX crossings
                          #   (src/lib, components, features/*; see apps/web/README.md)
services/transfer/        # move applications, consent, gateway client, demo controls
mocks/                    # stand-ins for government systems
  camdx-gateway/          # pretends to be CamDX (X-Road style)
  gdi-hub/                # pretends to be MoI GDI registry
  adapter/                # loads data files into gdi-hub
    mapping.json          # their field names -> our field names
    placeholder.json      # small fake dataset for development
    examples/             # rehearsal of a differently shaped organizer dataset + its mapping
    data/                 # organizer data goes here (git-ignored)
scripts/
  smoke-test.sh           # curl walkthrough of the exchange (mocks-only setup)
docs/                     # API.md (transfer contract), DEMO.md, REHEARSAL-NOTES.md
```

## Team (MVP, 2026-12-12): who owns what

Three developers work in parallel. Stay in your own folders; for a shared file, tell the others
before you change it.

| Owner | Folders |
| --- | --- |
| Backend | `services/transfer/`, `mocks/`, `scripts/`, `docs/API.md` |
| Citizen frontend | `apps/web/src/features/citizen/` |
| Officer frontend | `apps/web/src/features/office/` |
| Shared | `apps/web/src/lib/`, `components/`, `styles/`, `layout/`, `App.jsx`, `features/camdx/`, `features/demo/` |

- `docs/API.md` is the contract between backend and frontends. A backend change to a route, body or
  response field updates it in the same commit; add fields rather than rename or remove them.
- One branch per piece of work (`feat/citizen-…`, `feat/office-…`, `feat/transfer-…`), merged into
  `main` when `npm test` and `npm run walkthrough` pass.

## Tech stack (do not add other dependencies without asking)

- Node.js 20+, plain JavaScript (ES modules), Express, `better-sqlite3`, `dotenv`
- Tests: `vitest` + `supertest`
- Root: npm workspaces + `concurrently`
- Each service: `src/index.js` (start server), `src/app.js` (Express app, exported for tests),
  `src/db.js` (SQLite setup), `test/`
- Web (approved 2026-12-08): `react`, `react-dom`, `vite`, `@vitejs/plugin-react`; plain CSS, no UI
  library, inline SVG icons

## Commands

- `npm install` — install all workspaces
- `npm run dev` — everything: gateway (consent check on), gdi-hub, transfer, web
- `npm run dev:mocks` — camdx-gateway (with `--no-consent`) and gdi-hub only
- `npm test` — run all tests
- `npm run import -- <file> [...] [--mapping <file>] [--dry-run]` — load data files into gdi-hub
- `npm run seed` — load `mocks/adapter/placeholder.json`
- `bash scripts/smoke-test.sh [--reset]` — mocks-only walkthrough (needs `npm run dev:mocks`)
- `npm run build:web` — production build of the web app
- `npm run walkthrough` — click through every scenario in headless Edge/Chrome (needs `npm run dev`)

## Ports and env (`.env`, copied from `.env.example`)

| Service       | Port | Env var for URL |
| ------------- | ---- | --------------- |
| camdx-gateway | 4000 | `GATEWAY_URL`   |
| gdi-hub       | 4100 | `GDI_HUB_URL`   |
| transfer      | 4001 | `TRANSFER_URL`  |
| web (Vite)    | 5173 | `WEB_URL`       |

`CONSENT_CHECK_URL` (default `http://localhost:4001/consents`) is where the gateway asks about consent.

Never hard-code URLs or ports; read them from env with these defaults.

## Shared conventions (every mock)

**Response envelope — always:**

```json
{ "error": 0, "message": "Success", "data": {} }
```

**Error codes:** `0` success · `400` not found · `403` no consent / not allowed for this request ·
`409` already has active residence · `421` client not allowed · `422` invalid data ·
`423` person deceased or ID card lost · `504` provider unreachable

Always return HTTP status 200 for `error: 0`; use the matching HTTP status otherwise
(400, 403, 409, 421→403, 422, 423, 504).

Every service: `GET /health` → `{ "error": 0, "message": "ok", "data": { "service": "<name>" } }`.
Log one line per request: method, path, status, ms.

## Data rules

- Field names and formats follow CamDigiKey KYC style: `idNumber` (9-digit string), `firstNameKh`,
  `lastNameKh`, `firstNameEn`, `lastNameEn` (uppercase), `gender` (`M`|`F`), `dob` (`yyyy-MM-dd`).
- Address codes follow the NCDD gazetteer: province 2 digits, district 4, commune 6, village 8;
  each code starts with its parent's code.
- **The organizers will provide realistic mock data on Day 1. Their structure wins.** Only
  `mocks/adapter/mapping.json` and the importer should change to fit it — gdi-hub's API stays the
  same. Keep our schema easy to extend.
- Never commit files in `mocks/adapter/data/`.

## Mock 1: gdi-hub (port 4100)

Pretends to be the MoI General Department of Identification registry.

**Tables:**

- `persons`: idNumber PK, kidc (nullable), firstNameKh, lastNameKh, firstNameEn, lastNameEn,
  gender, dob, birthVillageCode, maritalStatus (`SINGLE|MARRIED|DIVORCED|WIDOWED`),
  status (`ALIVE|DECEASED`)
- `id_cards`: idNumber, issuedDate, expiredDate, status (`ACTIVE|EXPIRED|LOST`)
- `civil_records`: recordNo PK, type (`BIRTH|MARRIAGE|DEATH`), personIdNumber, spouseIdNumber,
  eventDate, villageCode
- `households`: householdId PK, residenceBookNo, villageCode, houseNo, street,
  tenure (`OWNER|RENTER`), status (`ACTIVE|CLOSED`)
- `household_members`: id PK, householdId, idNumber, relationshipToHead
  (`HEAD|SPOUSE|CHILD|RELATIVE|OTHER`), fromDate, toDate (null = active)
- `gazetteer`: code PK, level (`PROVINCE|DISTRICT|COMMUNE|VILLAGE`), nameKh, nameEn, parentCode
- `processed_requests`: requestId PK, action, result JSON (for idempotency)

**Endpoints:**

- `GET /persons/:idNumber`
- `POST /persons/verify` body: idNumber + any name/dob/gender fields →
  `{ idNumber, score, incorrectFields }` (score = matching ÷ compared fields)
- `GET /persons/:idNumber/id-card`
- `GET /persons/:idNumber/household` → active household + relationship, or 400
- `POST /residence/move-out` `{ requestId, idNumber, fromHouseholdId, date, newHeadIdNumber? }`
- `POST /residence/move-in` `{ requestId, idNumber, villageCode, houseNo, street, tenure, date,
householdId?, relationshipToHead? }` (join existing household if given, as `relationshipToHead`,
default `OTHER`, never `HEAD`; else create one with person as HEAD). A new household gets its
`residenceBookNo` from the registry (`RB-{district}-{next number}`); the result returns it.
- `GET /gazetteer?parent=<code>` (no parent → provinces)
- `POST /admin/import` → replace all data with a mapped dataset; rows the schema rejects are skipped
  and listed. The dataset becomes the reset baseline.
- `POST /admin/reset` → reload the last import, or the placeholder if nothing was imported (demo only)

Decisions (2026-12-05): `requestId` is unique per action, so move-out and move-in use different ids
(`MV-0001-OUT`, `MV-0001-IN`); reusing one for the other action → `422`. A LOST card only warns
(rule 3 wins over the 423 legend). Deceased → `423` on verify and moves; plain reads still return
the record.

**Business rules (each needs a test):**

1. One active residence per person: `move-in` → `409` if an active membership exists.
2. Unknown person → `400`; deceased → `423`.
3. ID card EXPIRED/LOST → return a `warnings` array, do not block.
4. HEAD moving out while others remain → `newHeadIdNumber` required, else `422`.
5. Last member leaves → household `CLOSED`.
6. Never delete history; move-out only sets `toDate`.
7. Idempotent by `requestId`: same request again returns the stored result, no new change.
8. Move-out and move-in each run in a single SQLite transaction.

## Mock 2: camdx-gateway (port 4000)

Pretends to be CamDX (based on X-Road): one secure, logged channel between institutions.

**Routing:** `/r1/CAMBODIA/GOV/{MEMBER}/{SUBSYSTEM}/*` → provider base URL:

- `MOI/GDI` → `GDI_HUB_URL`

Forward method, path remainder, query and JSON body. Return the provider's response unchanged.

**Required headers:**

- `X-Road-Client: CAMBODIA/GOV/{MEMBER}/{SUBSYSTEM}` — who is calling
- `X-Request-Id: <move request id>` — which application the call is for

**Checks, in order:**

1. `X-Road-Client` present and known → else `421`
2. An access rule allows client + provider + method + path → else `421`
3. Consent: if `CONSENT_CHECK_URL` is set, `GET {CONSENT_CHECK_URL}/{requestId}` must return
   `data.active: true` → else `403`. If not set (mocks-only phase), skip this check and log
   `consent: "skipped"`.
4. Forward; on network error → `504`
5. **Always** write one `exchange_log` row, including denied calls

**Tables:**

- `members`: client (e.g. `CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER`), name
- `access_rules`: client, provider (`MOI/GDI`), method, pathPattern (e.g. `/persons/*`)
- `exchange_log`: id, timestamp, client, provider, method, path, requestId, result
  (`ALLOWED|DENIED`), errorCode, consent (`ok|skipped|missing`), durationMs

**Seed rules:**
| Client | Provider | Allowed |
|---|---|---|
| `CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER` | `MOI/GDI` | GET `/persons/*`, POST `/persons/verify`, POST `/residence/*`, GET `/gazetteer` |
| `CAMBODIA/GOV/MOP/IDPOOR` | `MOI/GDI` | GET `/persons/*/household` |

**Admin endpoints (not routed through checks):**

- `GET /log?requestId=&limit=` → log rows, newest first
- `GET /members`, `GET /rules`
- `POST /admin/reset` → empty the exchange log (demo only)
- `GET /health` also returns `consentCheck: "on" | "skipped"`; `--no-consent` forces skipped

Also: `*` in a path pattern matches one segment, a trailing `*` one or more. Paths with `..`,
encoded dots or slashes, backslashes or empty segments are refused (`421`): without that,
`/residence/../admin/reset` passes the `/residence/*` rule. `errorCode` in the log is the
gateway's code when refused and the provider's code when forwarded.

## Mock 3: adapter

- `mocks/adapter/import.js <file>`: reads JSON (array or object of arrays) or CSV, applies
  `mapping.json`, validates required fields, writes into gdi-hub's SQLite (via a shared db module
  or by calling a gdi-hub admin import endpoint — prefer the endpoint: `POST /admin/import`).
- `mapping.json`: `{ "persons": { "theirField": "ourField", ... }, "households": {...}, ... }`.
  Start as identity mapping.
- If the data has persons but no households, generate one household per distinct address and mark
  `generated: true`.
- Print a summary: rows imported per table, rows skipped and why.
- Built extras: `--mapping <file>`, `--dry-run`, `--table <name>`; optional `_tables` (their table
  names → ours) and `_values` (their codes → ours) in the mapping; repairs dropped leading zeros,
  day-first dates, Excel day numbers. Example: `mocks/adapter/examples/organizer-sample/`.

## Product: transfer (port 4001)

Runs the move application and makes every registry call through CamDX as
`CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER`, with `X-Request-Id` = the application id (`MV-0001`).
Every route, body and response the web app uses: `docs/API.md`.

- States: `DRAFT → SUBMITTED → APPROVED → COMPLETED`; `REJECTED`, `CANCELLED`, `FAILED` (retry).
- Start needs `consent: true`; then GDI verify (score must be 1) and the current household.
- Consent is active while the application is open and closes with it; `GET /consents/:requestId`
  answers the gateway.
- Only an officer of the destination commune decides. Approval runs move-out, then move-in; old
  commune has no step (rehearsal default, see `docs/REHEARSAL-NOTES.md`).
- Residence books (2026-12-08): the registry is the record, the paper book a copy. A completed
  move queues `book_tasks`: `ISSUE_NEW` at the new commune (printed → collected, the mover's one
  visit) and, at the old commune, `REMOVE_MEMBER`, `REISSUE_NEW_HEAD` or `CANCEL_BOOK` (done when the
  family visits, never the mover). `GET /book-tasks?commune=`, `POST /book-tasks/:id/printed|done`,
  only by an officer of that commune. No registry access needed.
- Each application has a `timeline` (started, submitted, approved, registered, bookReady,
  bookCollected) shown as "How long it took".
- Demo identities and officers are in `src/demo.js` (fake, match the placeholder). `/demo/reset`,
  `/demo/probe` drive the demo controls.

## Product: web (port 5173)

React + Vite, proxied to transfer at `/api`. Stage view: citizen phone, commune office, CamDX
crossings side by side. Structure and conventions: `apps/web/README.md`. All API calls go through
`src/lib/transfer.js`; all UI wording for statuses and events is in `src/lib/labels.js`; lists that
grow (office inbox, residence books, CamDX log) are paginated on the client. Design: accessible civic style, royal blue for actions, green/red outcomes
always with icon and words, Khmer-first headings (Kantumruy Pro + Atkinson Hyperlegible).

## Placeholder dataset (`mocks/adapter/placeholder.json`)

8–10 fake people in 3 families across 3 communes: one commune in Prey Veng (province `14`), two in
Phnom Penh (province `12`). Include:

- Sophea CHAN, idNumber `010682723`, firstNameEn `SOPHEA`, living in Prey Veng as CHILD in her
  parents' household — the demo citizen who moves to Phnom Penh
- one person with an EXPIRED ID card
- one household head who lives alone (to test household closing)
- matching gazetteer rows for every code used
  All names and numbers are fake.

## Smoke test (`scripts/smoke-test.sh`) — "show me it works"

With mocks running, print each step with a header and pretty JSON (use `jq` if available):

1. Health of both mocks (camdx-gateway, gdi-hub)
2. Through the gateway as RESIDENCE-TRANSFER, `X-Request-Id: MV-0001`: get Sophea
3. Verify Sophea with `firstNameEn: SOPHIA` → shows `incorrectFields: ["firstNameEn"]`
4. Get her household
5. Move-out from the Prey Veng household
6. Move-in to a Phnom Penh village
7. Try move-in again with a new requestId → `409` (double registration blocked)
8. Call GDI with an unknown client header → `421` (denied)
9. Show the exchange log for `MV-0001` and the denied call

## How to work in this repo

- One small step at a time. After each step: run it, run tests, show me what changed.
- Only touch the folder for the current step unless I say otherwise.
- Follow this file exactly; don't invent endpoints, fields or libraries. If something is missing or
  unclear, ask.
- Write tests for every business rule before moving to the next mock.
- Keep code simple and readable; short comments only where logic isn't obvious.
- Suggest a commit message after each working step. Don't push.
- Never put secrets or real personal data in code or commits.
