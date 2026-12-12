# Lumnov web app

React + Vite, plain CSS. Three panes on one stage: the citizen's phone, the commune office, and
the live CamDX log. Everything talks to the transfer service only (`/api`, proxied by Vite).

## Run

```bash
npm run dev            # from the repo root: mocks, transfer and this app → http://localhost:5173
```

The app alone (`npm run dev -w apps/web`) still needs the transfer service and the mocks running.

## Who works where

- Citizen screens: `src/features/citizen/`. Office screens: `src/features/office/`.
- `lib/`, `components/`, `styles/`, `App.jsx` are shared: tell the others before changing them.
- What the server sends and accepts: `docs/API.md`. Full ownership map: "Team" in `CLAUDE.md`.
- Open one view alone with `#/citizen` or `#/officer`.

## Where things are

```
src/
  main.jsx                 entry: global CSS, then <App />
  App.jsx                  shell: top bar, stage with the three panes, toast
  layout/Topbar.jsx        brand + view switcher (Stage / Citizen / Office / CamDX)
  lib/
    transfer.js            every API call, one function each  ← start here
    api.js                 fetch wrapper: { error, message, data } → data or ApiFailure
    usePoll.js             load now and every N ms (how the panes stay in step)
    usePagination.js       client-side pages over a list
    router.js              hash views (#/citizen), all panes stay mounted
    labels.js              every status, code and event → the words shown
    format.js              names (family name first), Phnom Penh time, durations
  components/              shared, no data fetching: Heading (Khmer over English), Address,
                           StatusPill/Pill, Note/ErrorNote, Timing, Pager, Toast, Icon
  features/
    citizen/               CitizenPhone (step machine) + steps/ (SignIn … MoveStatus)
    office/                OfficeConsole, Inbox, MoveFile, BookTasks
    camdx/                 CrossingsLedger, Crossing
    demo/                  DemoControls (demo only)
  styles/                  tokens.css (colours, type, spacing), base, components, layout
```

Each feature imports its own CSS (`citizen.css`, `office.css`, `camdx.css`).

## Changing things

| To change | Edit |
| --- | --- |
| Wording of a status, event or field | `src/lib/labels.js` |
| Colours, type sizes, spacing | `src/styles/tokens.css` |
| An API call or its parameters | `src/lib/transfer.js` (contract: `docs/API.md`) |
| A citizen step | `src/features/citizen/steps/` (order in `CitizenPhone.jsx`) |
| The office decision or residence books | `src/features/office/MoveFile.jsx`, `BookTasks.jsx` |
| Items per page | `PAGE_SIZE` in `Inbox.jsx` (6), `BookTasks.jsx` (5), `CrossingsLedger.jsx` (10) |

## How data moves

- No global store. Each screen polls what it shows with `usePoll` (every 1.5–2 s), so a decision
  in the office shows up on the phone without a reload.
- `App` keeps only three things: the application highlighted in the CamDX pane (`focusId`), a key
  to remount everything after a demo reset, and the toast message.
- Lists are paginated on the client (`usePagination` + `<Pager>`). The server returns whole lists;
  the CamDX log returns the latest 40 calls.

## Conventions

- Headings: `<Heading kh="…">English</Heading>`, Khmer first. Have Khmer text checked by a native speaker.
- Outcomes are never colour alone: icon + words (`StatusPill`, `Note`).
- Accessibility: visible labels, 44px touch targets, the focus ring from `tokens.css`, reduced motion
  respected (`base.css`). Container queries in `office.css` follow the pane width, not the window.
- Plain CSS with BEM-style names (`block__element--modifier`). Keep class names stable: the
  walkthrough below finds elements by them.
- No UI library, inline SVG icons (`components/Icon.jsx`). New dependencies need approval (see `CLAUDE.md`).

## Checking a change

```bash
npm run build:web      # compiles
npm run walkthrough    # with npm run dev running: clicks through every scenario in headless Edge/Chrome
```

The walkthrough resets the demo data, then signs in, consents, moves Sophea, approves, handles the
residence books at both communes, shows refused calls, pages the CamDX log, and checks the
name-typo and household-head cases and the mobile views. Screenshots go to `apps/web/.walkthrough/`.
It finds Edge or Chrome by itself; otherwise set `BROWSER_PATH`.

## Demo-only parts

`features/demo/DemoControls.jsx`, the demo identity picker in `steps/SignIn.jsx`, and the officer
picker in `OfficeConsole.jsx` stand in for CamDigiKey and real staff accounts. Remove them (and
`/demo/*` on the server) for anything beyond the demo.
