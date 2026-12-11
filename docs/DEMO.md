# Running the demo

## Start

```bash
npm install
npm run dev     # camdx-gateway :4000, gdi-hub :4100, transfer :4001, web :5173
```

Open <http://localhost:5173>. The **Stage** view puts the three sides next to each other: the citizen's
phone, the new commune's office, and the CamDX gateway. It needs a screen at least 1200px wide (a
1920×1080 projector is ideal); narrower screens switch to tabs (Citizen, Office, CamDX).

Press **Reset demo** before every run. It reloads the last imported registry data (the placeholder
if nothing was imported), empties the CamDX log and deletes all moves.

Stop everything with Ctrl+C in the `npm run dev` terminal.

## Script, about 6 minutes

1. **The problem (30 s).** Moving commune today means a relocation letter from the old commune and
   a trip back to get it. Point at the three panes: the citizen, the new commune's office, and CamDX
   between them.
2. **Sign in (30 s).** On the phone, pick **CHAN Sophea** (stand-in for CamDigiKey).
3. **Consent (30 s).** Read the three lines aloud: what is shared, who sees it, for how long. Agree.
   In the CamDX pane, the identity check and the household lookup cross the gateway with
   "consent checked".
4. **Current home and new address (60 s).** Her household comes from GDI. Choose Phnom Penh, Tuol
   Kouk, Phsar Depou Ti Muoy, Phum 2, house 88, St. 289, "I rent". Review, then **Submit move**.
5. **The commune office (60 s).** Within two seconds the move appears in the Phsar Depou Ti Muoy
   office: identity matched, from and to. **Approve move.**
6. **The proof (60 s).** The phone says Moved. In CamDX, move-out and move-in crossed the gateway, and
   the consent closed. Press **After consent closed**: CamDX refuses with 403, because access ended
   with the application. Press **Unknown system**: refused with 421.
7. **The residence books (45 s).** Office pane, **Residence books**: the new book (number from the
   registry) is waiting to print. **Mark printed**: the phone says "ready, this is your only visit".
   **Mark collected.** Switch the officer to **Ouk Vannak, Kampong Leav**: the old commune has
   "Remove CHAN Sophea from the family book, when the family next brings it". Nobody travels back.
8. **Close (30 s).** Point at "How long it took": in real life the days are in commune review and
   printing, not in moving paper. One visit instead of two, no relocation letter, every exchange
   checked and logged.

### Other scenarios (pick the officer of the destination commune in the office pane)

| Citizen | Shows |
| --- | --- |
| CHAN Vuthy | Household head: must name the next head (his wife) before leaving; the old commune reissues the family book with her as head |
| SOK Piseth | Lives alone: his old household closes and its book is cancelled |
| LIM Chanthou | Expired ID card: the move goes through with a warning to renew |
| CHAN Sophia | Name typo: stopped at the identity check, nothing changes |

Officers: Chea Sokunthea (Phsar Depou Ti Muoy, Tuol Kouk), Mao Rithy (Tonle Basak, Chamkar Mon),
Ouk Vannak (Kampong Leav, Prey Veng).

## If something breaks

- **"Lumnov cannot reach its services"**: one of the four processes stopped. Read the
  `npm run dev` terminal, then restart it.
- **Port already in use** (Windows): `netstat -ano | findstr :4000`, then `taskkill /PID <pid> /F`.
- **Fallback without the UI**: `npm run dev:mocks`, then `bash scripts/smoke-test.sh --reset` walks the
  same exchange in the terminal (placeholder data only).
