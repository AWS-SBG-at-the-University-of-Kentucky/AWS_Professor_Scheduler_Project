# AWS Professor Scheduler — FacultyPlan

A local faculty preference and assignment prototype with **preloaded University of Kentucky Spring 2027 offerings**. Users open the semester and see its sections immediately. No spreadsheet upload or empty-semester setup is required.

## Run

Requires Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173/**. Choose a role on the first visit; the choice is remembered across reloads. Each new `npm run dev` forgets the saved role so the role picker appears again (demo data is kept). Draft professors start on My preferences, while schedulers open the assignment overview. Phone layouts use stacked cards and a bottom navigation bar, with scalable text and accessible controls. On Windows PowerShell, use `npm.cmd` if execution policy blocks `npm.ps1`.

## Test the workflow

1. The overview opens with **260 sections, 62 courses, and 45 real instructor names**, prepared from the supplied UK export. Lecture/lab components retain their rooms, times, and date ranges.
2. CS 115 already has 3 credits from the supplied course catalog. **Course settings** displays built-in credits and their source. Variable-credit ranges use their maximum, as requested; documented zero-credit courses remain zero. Only courses absent from the supplied PDF need manual confirmation.
3. In **Faculty directory**, manage Isaac Batts. Set a 9-credit teaching limit, check CS 115 as qualified, and save. Faculty qualifications and teaching limits require confirmation; they are not inferred from source instructor names.
4. Switch to **Professor view**, choose Isaac Batts, and open **My preferences**. Rank CS 115 and enter Monday/Wednesday/Friday availability from 09:00 to 17:00. Submit.
5. Return to **Scheduler view** and search for **CS 115 001** in the overview. Select Isaac inline and save the pending approval.
6. Open Isaac's **My schedule**. Its lecture and lab meetings appear together. Reload to verify persistence.

Source instructor names are reference information, not already-approved assignments. New semesters appear only when their own prepared dataset has been added; another semester's timetable is never silently copied. See [prepared offerings](docs/OFFERINGS.md) for data preparation, limitations, and provenance.

Schedulers can open **Review preferences** from the faculty directory or a section's eligibility summary to see saved rankings, availability, and exact assignment blockers. Preferences guide matching and have no separate approval step; the scheduler approves teaching assignments. The section summary links to missing credit, qualification, and teaching-limit settings and identifies uncovered lecture/lab meetings. See [credit catalog details](docs/CREDITS.md) for the supplied source, range policy, and unmatched offerings.

## Checks

```sh
npm run check
npm run test:e2e
npm run preview
```

The checks cover matching, prepared source reconciliation, unknown credits, persistence, approvals, competing tabs, mobile layout, and accessibility. Synthetic data remains in `src/seed.ts` solely for isolated rule/interaction tests; it is not the application's starting dataset.

Browser tests cover Chromium, Firefox, WebKit, and mobile Chrome/Safari layouts. Install their browsers with `npx playwright install chromium firefox webkit`, or select a project with `npm run test:e2e -- --project=chromium`. `PLAYWRIGHT_EXECUTABLE_PATH` can select a compatible installed Chromium executable; `PLAYWRIGHT_BASE_URL` can select a free test port. `PLAYWRIGHT_EXTERNAL_SERVER=1` uses an already running test server.

## Data and matching

Eligibility requires known course credits (including documented zero-credit courses), faculty qualification, availability covering every component meeting, no overlap with approved assignments, and enough semester teaching capacity. Recommendations do not reserve sections. Batch approval validates the complete resulting schedule and persists all approvals and audit events together, or saves nothing.

Ranking uses course choice, meetings outside preferred hours, teaching-load proportion, and faculty ID. Lower-ranked approvals require a reason. Draft preferences are usable and labeled in review. Adjacent meetings do not overlap; disjoint component date ranges do not create a conflict.

Data is stored separately for each prepared term in browser storage. The previous synthetic/import prototype's storage is retained in its original namespace. **Reset planning** restores the selected term's prepared offerings and clears that term's local planning changes.

## Code organization

| Area | Entry point |
| --- | --- |
| Shared types | `src/domain.ts` |
| Prepared-term registry and initial state | `src/prepared.ts` |
| Built-in credit catalog and saved-data upgrades | `src/credits.ts`, `src/data/course-credits.json` |
| Reviewed UK offerings | `src/data/spring-2027.json` |
| Development-time workbook preparation | `scripts/prepare-uk-catalog.py` |
| Matching and validation | `src/matching.ts` |
| Persistence, commands, CSV | `src/store.ts` |
| Screens | `src/main.ts`, `src/styles.css` |
| Synthetic test fixtures | `src/seed.ts` |

## Prototype boundaries

This is a browser-local Vite/TypeScript prototype. It does not provision or connect to AWS, authenticate university users, synchronize myUK, or share data between devices. Role switching is demo identity, even though the offerings and instructor names are real. Faculty privacy and authorization must be enforced by the hosted backend, not the browser role selector.

The availability form currently supports one availability/preference window per weekday. Unscheduled offerings are visible but excluded from fixed-time assignment. Team teaching and room conflict optimization are not implemented. The prepared source's lecture/lab structure and section-specific topics are preserved.

See [the handoff guide](docs/DEMO.md) for the AWS review and cost-estimate gate. This change deploys no infrastructure.
