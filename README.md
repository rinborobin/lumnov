# Lumnov

CamDX Hackathon 2026 prototype. A citizen who moved to a new commune updates their residence once;
the new commune approves, and the government systems exchange the records through a CamDX-style
gateway. No paper relocation letter, no trip back to the old commune.

```bash
npm install
npm run dev     # everything, then open http://localhost:5173
npm test        # all tests
npm run walkthrough   # with npm run dev running: click through the demo in a headless browser
```

| Folder | What it is |
| --- | --- |
| `apps/web` | Citizen phone flow, commune office console, live CamDX crossings |
| `services/transfer` | Move applications, consent, every registry call through CamDX |
| `mocks/camdx-gateway` | Stand-in for CamDX (X-Road style): access rules, consent check, exchange log |
| `mocks/gdi-hub` | Stand-in for the MoI GDI identity and residence registry |
| `mocks/adapter` | Loads organizer data files into gdi-hub through `mapping.json` |

- How to run and present the demo: [`docs/DEMO.md`](docs/DEMO.md)
- What the rehearsal taught us, the Day 1 data procedure and open decisions:
  [`docs/REHEARSAL-NOTES.md`](docs/REHEARSAL-NOTES.md)
- The API the web app uses (backend ↔ frontend contract): [`docs/API.md`](docs/API.md)
- Frontend structure: [`apps/web/README.md`](apps/web/README.md)
- Rules for coding agents, and who owns which folders: [`CLAUDE.md`](CLAUDE.md)

All people, ID numbers and addresses in this repo are fake.
