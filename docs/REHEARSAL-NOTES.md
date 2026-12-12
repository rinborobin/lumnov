# Rehearsal notes, 2026-12-08

Every milestone was built once before the hackathon, to learn the procedure, check that it is
feasible, and find what to do differently on the day.

## Verdict: feasible

The whole chain runs on one laptop with four processes: citizen signs in and consents → CamDX
gateway checks the caller, the access rule and the consent, and logs the call → GDI registry →
the new commune's officer approves → GDI ends the old registration and records the new one →
consent closes and CamDX refuses any further access.

- 125 automated tests: gdi-hub 58, camdx-gateway 29, adapter 14, transfer 24. The transfer tests
  run against the real gateway and the real gdi-hub, with the consent check on.
- A scripted browser run clicks through every scenario, residence books included, in about 40 seconds. By hand, the main
  demo takes about 3 to 4 minutes.

The risk is not the code. It is the organizer data (its shape, and whether it has a gazetteer)
and a few decisions nobody has made yet (see "Adjust").

## What was built

| Milestone | Result |
| --- | --- |
| M1 Mock systems | gdi-hub, camdx-gateway, adapter, `scripts/smoke-test.sh` (12 checks) |
| M2 Day 1 data | A made-up organizer format (`mocks/adapter/examples/organizer-sample/`) imported with only a mapping file; one of its citizens then moved through the unchanged API |
| M3 Transfer service | Move applications, consent per application, officer decisions, retry after a failed step, demo reset and probes |
| M4 Web app | Citizen phone flow, commune office console, live CamDX crossings, demo controls; Khmer and English |
| M5 Demo-ready | `docs/DEMO.md`, Reset demo, refused-call buttons |

## Day 1: loading the organizer data (rehearsed)

1. Put their files in `mocks/adapter/data/` (git-ignored, never committed).
2. Dry run with the default mapping to see what doesn't match:
   `npm run import -- mocks/adapter/data/<file> [<file> ...] --dry-run`
   It lists tables it doesn't recognise and columns it ignores.
3. Start a mapping from `mocks/adapter/examples/organizer-sample/mapping.json`. Fill in `_tables`
   (their file or table names → ours), the field names, and `_values` (their codes → ours).
4. Dry run again with `--mapping <file>` until every skipped row is understood. The adapter already
   repairs dropped leading zeros, day-first dates, Excel day numbers, date-times and lower-case
   codes, and generates households from person addresses when the data has none.
5. Import for real, with the mocks running: same command without `--dry-run`. This dataset is now
   what Reset demo goes back to.
6. Edit `services/transfer/src/demo.js`: the demo citizens must be people from their data (same
   names and date of birth, or the identity check rejects them), and the officers' commune codes
   must exist in their gazetteer.
7. Click through once in the Stage view.

In the rehearsal, steps 2 to 5 took a few minutes for two small files.

## Do

- **Commit before the hackathon.** Nothing in this repo is committed yet.
- Run the demo twice from a cold start on the demo laptop, with the projector connected.
- Keep the Stage view for the pitch. The CamDX pane is the proof judges remember.
- Ask the organizers on Day 1: does their data have a gazetteer, households and ID cards? Is a real
  CamDigiKey sandbox available?

## Don't

- Don't change gdi-hub's schema or API to fit their field names. Map them in the adapter.
- Don't run the smoke test on organizer data: it uses Sophea from the placeholder. If you need it,
  run `npm run seed`, then re-import their data afterwards.
- Don't stop the dev servers by killing processes on Windows. That leaves `node --watch` running.
  Use Ctrl+C in the `npm run dev` terminal.
- Don't rely on venue Wi-Fi: the fonts load from Google Fonts. Without internet the app works, but
  Khmer falls back to a system font.

## Adjust: decisions to make before or on Day 1

1. **The old commune's role.** Approval by the new commune ends the old registration in the registry
   automatically. The old commune's only work is the paper book (see 2), done when the family
   visits, never by the mover. Check this is acceptable to the organizers.
2. **The physical residence book.** Built (2026-12-08): the registry is the record and the book is a
   printed copy of it. GDI assigns the new book number at move-in (`RB-{district}-{next number}`,
   an assumption). The new commune marks the book printed, then collected: the mover's one visit.
   The old commune gets a task to strike the mover from the family book, reissue it with the new
   head, or cancel it if nobody is left. Ask on Day 1: is the paper book still legally required?
   Who assigns book numbers, and in what format? Would a digital certificate (QR checked against
   the registry) be accepted instead? If yes, the mover's last visit disappears too.
3. **Durations for the pitch.** Every application shows "How long it took" per step. In the demo
   everything takes seconds; real durations come from commune review and printing. Don't quote
   today's paper process in days without a source: ask the organizers or a commune official on
   Day 1. What can be claimed without a source: visits drop from at least two (old and new commune,
   often in different provinces) to one, and the relocation letter disappears.
4. **Place names through CamDX.** Each address takes about five gazetteer calls, logged under the
   citizen's consent. It's public reference data. Load it once at start-up instead, or give it a
   route without consent. The UI already shows these as quiet rows.
5. **CamDigiKey.** Sign-in is a demo picker. A real integration needs credentials from the organizers.
6. **Error 423.** `CLAUDE.md` says "deceased or ID card lost", but rule 3 says a lost card only warns.
   This build warns. Decide whether the transfer service should block a lost card.
7. **Joining an existing household.** The API supports it (`householdId`, `relationshipToHead`); the
   UI only creates a new household.
8. **Officer accounts.** Any officer can be chosen from a list; no real sign-in.
9. **Khmer text.** Have a native speaker check every Khmer label before the demo.
10. **Notifications.** None. The citizen sees updates only in the app.

## Tooling findings (Windows 11, Node 26, npm 12)

- For a new workspace, run `npm install` first, then `npm install <pkg> -w <folder>`. Otherwise
  npm says "No workspace folder present".
- npm 12 blocks install scripts. `better-sqlite3` 13 ships prebuilt binaries, so it works anyway. If
  `node -e "require('better-sqlite3')"` fails on another laptop, run
  `npm install-scripts approve better-sqlite3` and install again.
- `jq` is not installed: the smoke test falls back to Node for pretty JSON.
- The Playwright plugin needs Google Chrome, which isn't installed. The browser checks used headless
  Edge through the DevTools protocol instead.
- The gateway log stores UTC timestamps; the UI shows Phnom Penh time.

## Fixed because of the rehearsal

- **Gateway:** `POST /residence/../admin/reset` matched the `/residence/*` rule and would have wiped
  GDI. Paths with `..`, encoded dots or slashes, backslashes or empty segments are now refused (421).
- **Gateway:** the consent check broke the mocks-only smoke test once the transfer service existed.
  Added `--no-consent` (used by `dev:mocks`), `consentCheck` in `/health`, and `POST /admin/reset`
  to clear the log.
- **gdi-hub:** added `POST /admin/import`. Reset now reloads the last import, so organizer data
  survives Reset demo.
- **Adapter:** skip reasons quote the value as it is in their file, not after conversion.
- **Web:** the office layout follows its pane's width; place-name lookups are one-line rows; rejection
  reasons are in plain language.

## Not done

- The browser walkthrough (`npm run walkthrough`) needs the stack running and Edge or Chrome, so it
  is not part of `npm test`.
- Real authentication, notifications, joining a household from the UI, a full old-commune view (it only sees its residence-book tasks).
