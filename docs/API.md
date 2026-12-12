# Transfer API: the contract between backend and frontends

The web app talks to one service only: **transfer** (`services/transfer`). This file is what the
frontend can rely on. Change it in the same commit as the backend code, and tell the frontend devs.
Prefer adding fields over renaming or removing them; the frontends ignore fields they don't use.

To see a real response, run `npm run dev` and open for example
`http://localhost:4001/applications/MV-0001` (after one application was started).

## Basics

- **From the web app:** call `/api/<path>`. Vite proxies it to `TRANSFER_URL` (default
  `http://localhost:4001`) and drops `/api`. Every call is already wrapped in
  `apps/web/src/lib/transfer.js`; add new ones there.
- **Envelope, always:** `{ "error": 0, "message": "Success", "data": … }`. `error` is `0` on success;
  otherwise it is the code below and `data` is `null`. `lib/api.js` returns `data` or throws
  `ApiFailure(code, message)`.
- **Messages are written for people.** Showing `message` as-is is fine.
- **Times** are ISO 8601 in UTC (`2026-12-12T04:28:37.261Z`); show them in Phnom Penh time
  (`lib/format.js`). Dates such as `dob` are `yyyy-MM-dd`.

| `error` | HTTP | Meaning here |
| --- | --- | --- |
| 400 | 400 | Not found: application, book task, or no such route |
| 403 | 403 | This officer may not do that, or the application's consent is closed (CamDX refused) |
| 409 | 409 | The person already has an open application (the message names it) |
| 422 | 422 | Invalid input, or the application is in the wrong status for this action |
| 504 | 504 | CamDX or the registry is not answering (`lib/api.js` also uses it when transfer itself is down) |
| 500 | 500 | A bug: the transfer terminal shows the stack trace |

**A refused move is not an HTTP error.** If the identity check fails at start, or a registry step
fails at approval, the call succeeds and the application comes back with status `REJECTED` (with a
`reason`) or `FAILED` (with an `error`). Always look at `status`.

## The application's life

```
DRAFT ──submit──▶ SUBMITTED ──approve──▶ APPROVED ──▶ COMPLETED
  │                  │                      │
  │                  ├──reject──▶ REJECTED  └──▶ FAILED ──retry──▶ APPROVED
  └──cancel──────────┴──cancel──▶ CANCELLED
```

- Open: `DRAFT`, `SUBMITTED`, `APPROVED`, `FAILED`. Closed: `COMPLETED`, `REJECTED`, `CANCELLED`.
- Consent is active while the application is open and closes with it. After that, CamDX refuses any
  registry call under this application id, so the gazetteer endpoint answers 403.
- One open application per person (409 on a second start).
- `APPROVED` lasts only while the registry calls run; the approve call normally returns `COMPLETED`.

## Endpoints

### Sign-in stand-ins (demo only)

| Call | Body / query | Returns |
| --- | --- | --- |
| `GET /demo/identities` | | `{ citizens: (Kyc & { scenario, mismatch? })[], officers: Officer[] }` |

These replace CamDigiKey and staff accounts for the demo. There is no session: the citizen screens
keep the chosen identity and send `idNumber`; the office screens send `officerId` with each action.

### Citizen

| Call | Body / query | Returns |
| --- | --- | --- |
| `POST /applications` | `{ idNumber, kyc: Kyc, consent: true }` | `Application`: `DRAFT`, or `REJECTED` if the details don't match GDI |
| `GET /applications?idNumber=` | 9-digit id | `ApplicationSummary[]`, newest first |
| `GET /applications/:id` | | `Application` |
| `GET /gazetteer?applicationId=&parent=` | no `parent` → provinces | `Place[]` (children of `parent`) |
| `POST /applications/:id/submit` | `{ villageCode, tenure, houseNo?, street?, newHeadIdNumber? }` | `Application`: `SUBMITTED` |
| `POST /applications/:id/cancel` | | `Application`: `CANCELLED` |

- **Start:** 422 without `consent: true`, a 9-digit `idNumber` or `kyc`; 409 if one is already open.
  The server verifies the details with GDI (`identity.score` must be 1) and loads the current
  household into `origin`.
- **Gazetteer:** goes through CamDX under the application's consent and is logged there; the server
  caches each list. Use it while the application is open: once it closes, CamDX refuses (403) any
  list the server hasn't cached yet. 422 without `applicationId`, 400 if the application doesn't exist.
- **Submit:** only in `DRAFT`. `villageCode` is 8 digits and must exist in the gazetteer; `tenure` is
  `OWNER` or `RENTER`; `houseNo` and `street` are optional, up to 100 characters. If the citizen is the
  household `HEAD` and others stay behind (`origin.relationshipToHead === 'HEAD'` and
  `origin.members` has others), `newHeadIdNumber` must be one of those members, else 422.
- **Cancel:** only in `DRAFT` or `SUBMITTED`.

### Commune office

| Call | Body / query | Returns |
| --- | --- | --- |
| `GET /applications?commune=` | 6-digit commune code | `ApplicationSummary[]` moving into it, newest first, no `DRAFT` |
| `POST /applications/:id/approve` | `{ officerId }` | `Application`: `COMPLETED`, or `FAILED` |
| `POST /applications/:id/reject` | `{ officerId, reason }` | `Application`: `REJECTED` |
| `POST /applications/:id/retry` | `{ officerId }` | `Application`: `COMPLETED`, or `FAILED` again |
| `GET /book-tasks?commune=` | 6-digit commune code | `BookTask[]`: `OPEN` first, then `READY`, then `DONE`; newest first within each |
| `POST /book-tasks/:id/printed` | `{ officerId }` | `BookTask`: `READY` |
| `POST /book-tasks/:id/done` | `{ officerId }` | `BookTask`: `DONE` |

- **Who may decide:** only an officer whose `commune` equals the application's `destinationCommune`
  (else 403). Approve and reject need `SUBMITTED`, retry needs `FAILED` (else 422). A double click on
  approve gets 422.
- **Approve** runs move-out, then move-in, at GDI through CamDX. A registry failure gives `FAILED` with
  `error: { step, code, message }`; retry repeats only the step that didn't finish.
- **Reject** needs a non-empty `reason`; the citizen sees it.
- **Book tasks** belong to one commune (`task.commune`); only its officers can act (else 403).
  - `ISSUE_NEW` (new commune) and `REISSUE_NEW_HEAD` (old commune): `OPEN` → printed → `READY` →
    done (collected) → `DONE`.
  - `REMOVE_MEMBER` and `CANCEL_BOOK` (old commune): `OPEN` → done → `DONE`. Printing them is 422.

### CamDX pane and demo controls

| Call | Body / query | Returns |
| --- | --- | --- |
| `GET /exchange-log` | | `LogRow[]`: the latest 40 CamDX calls of all applications, newest first |
| `GET /applications/:id/exchange-log` | | `LogRow[]` for one application (up to 200), newest first |
| `POST /demo/reset` | | `{ reset: true }`: registry back to its baseline, CamDX log and applications emptied |
| `POST /demo/probe` | `{ kind, applicationId }` | `{ call, result: { error, message } }` |

`kind` is `unknown-client` (a caller CamDX doesn't know → 421) or `closed-consent` (a registry read
under a closed application → 403; 422 while it is still open). The refusal is in `result`; the call
itself succeeds.

### For the gateway, not the frontends

`GET /consents/:requestId` → `{ requestId, active }`. CamDX asks this before every registry call.

## Shapes

**Kyc**: `{ idNumber?, firstNameKh, lastNameKh, firstNameEn, lastNameEn, gender: "M"|"F", dob }`.
English names are upper case. `application.citizen` is the same without `idNumber`.

**Officer**: `{ id: "OFF-120401", name, commune: "120401", communeEn, communeKh }`

**Place** (gazetteer row): `{ code, level: "PROVINCE"|"DISTRICT"|"COMMUNE"|"VILLAGE", nameKh, nameEn, parentCode }`.
Codes: province 2 digits, district 4, commune 6, village 8; each starts with its parent's code.

**Address**: `{ villageCode, province, district, commune, village }`, each level `{ code, nameEn, nameKh }`.

**Member**: `{ idNumber, lastNameKh, firstNameKh, lastNameEn, firstNameEn, relationshipToHead, fromDate }`,
`relationshipToHead` one of `HEAD`, `SPOUSE`, `CHILD`, `RELATIVE`, `OTHER`.

**ApplicationSummary** (lists):

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `"MV-0001"` | Also the `X-Request-Id` of every CamDX call for it |
| `idNumber` | string | |
| `status` | see above | |
| `citizen` | Kyc | From sign-in |
| `consent` | `{ active, givenAt, closedAt }` | |
| `identity` | `{ idNumber, score, incorrectFields[] }` or null | GDI verify; null if GDI refused the person |
| `origin` | object or null | Current household: `householdId`, `residenceBookNo`, `villageCode`, `houseNo`, `street`, `tenure`, `status`, `generated`, `relationshipToHead`, `fromDate`, `members: Member[]`, `address: Address` or null |
| `destination` | object or null | Set at submit: `villageCode`, `houseNo`, `street`, `tenure`, `address: Address` |
| `destinationCommune` | string or null | 6 digits; decides which office sees it |
| `newHeadIdNumber` | string or null | |
| `moveOut` | object or null | GDI result: `householdId`, `toDate`, `householdStatus` (`ACTIVE`, or `CLOSED` if the last member left), `newHeadIdNumber`, `warnings` |
| `moveIn` | object or null | GDI result: `householdId`, `householdCreated`, `residenceBookNo` (`RB-1204-004568`), `villageCode`, `relationshipToHead`, `fromDate`, `warnings` |
| `warnings` | `{ code, message }[]` | `ID_CARD_EXPIRED`, `ID_CARD_LOST`: shown, never blocking |
| `error` | object or null | When `FAILED`: `{ step: "move-out"\|"move-in", code, message }` |
| `reason` | string or null | Why it closed: rejection reason, "Withdrawn by the citizen", … |
| `decidedBy` | string or null | Officer's name |
| `createdAt`, `updatedAt` | ISO time | |

**Application** = ApplicationSummary plus three fields. `GET /applications/:id` and every `POST` on
an application return it.

| Field | Type | Notes |
| --- | --- | --- |
| `events` | `{ at, actor, type, detail }[]` | Oldest first. `actor` is `citizen`, `system` or an officer's name |
| `books` | `BookTask[]` | The residence-book work this move created (after `COMPLETED`) |
| `timeline` | object | `started`, `submitted`, `approved`, `registered`, `bookReady`, `bookCollected`: ISO time or null |

Event `type`s: `CONSENT_GIVEN`, `IDENTITY_VERIFIED`, `RESIDENCE_LOADED`, `SUBMITTED`,
`NEW_HEAD_CHOSEN`, `APPROVED`, `MOVED_OUT`, `MOVED_IN`, `BOOKS_QUEUED`, `COMPLETED`, `REJECTED`,
`CANCELLED`, `FAILED`, `RETRY`, `CONSENT_CLOSED`, `BOOK_PRINTED`, `BOOK_DONE`. Their wording on
screen is in `apps/web/src/lib/labels.js`.

**BookTask**:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | number | Use it in `/book-tasks/:id/…` |
| `applicationId` | string | |
| `commune` | string | The office that does it |
| `kind` | `ISSUE_NEW`, `REISSUE_NEW_HEAD`, `REMOVE_MEMBER`, `CANCEL_BOOK` | |
| `householdId`, `residenceBookNo` | string | The book concerned |
| `status` | `OPEN`, `READY`, `DONE` | |
| `createdAt`, `readyAt`, `doneAt` | ISO time or null | |
| `doneBy` | string or null | Officer's name |
| `citizen` | Kyc | The mover |
| `address` | Address | Of that household |
| `newHead` | Member or null | For `REISSUE_NEW_HEAD` |

**LogRow** (CamDX exchange log): `{ id, timestamp, client, provider, method, path, requestId,
result: "ALLOWED"|"DENIED", errorCode, consent: "ok"|"skipped"|"missing"|null, durationMs }`.
`client` is `CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER` for our calls; `errorCode` is the gateway's code
when refused and the registry's when forwarded.

## Demo data to test with

From `services/transfer/src/demo.js` and the placeholder registry (all fake):

| Who | Use it to see |
| --- | --- |
| Sophea CHAN `010682723` | The main move: Prey Veng → Phum 2, Phsar Depou Ti Muoy, Phnom Penh (`12040102`) |
| Vuthy CHAN `010682101` | Household head: must choose the new head before submitting |
| Piseth SOK `030927455` | Lives alone: his old household closes, old book task is `CANCEL_BOOK` |
| Chanthou LIM `020451302` | Expired ID card: completes with a warning |
| "SOPHIA" (typo) | Identity check fails at start: `REJECTED`, `incorrectFields: ["firstNameEn"]` |

| Officer | Commune |
| --- | --- |
| `OFF-120401` Chea Sokunthea | `120401` Phsar Depou Ti Muoy (Phnom Penh): Sophea's new commune |
| `OFF-120101` Mao Rithy | `120101` Tonle Basak (Phnom Penh) |
| `OFF-141001` Ouk Vannak | `141001` Kampong Leav (Prey Veng): Sophea's old commune |

`POST /demo/reset` (the Reset demo button) puts everything back.
