# Preloaded semester offerings

## User experience

Offerings are provided with the app. Users select a prepared semester, browse its sections, submit preferences, and approve assignments. There is no upload page or user-created empty semester. Currently the supplied source covers Spring 2027 only.

The starting catalog contains 260 sections across 62 courses and 45 instructor names. All 286 source rows are accounted for as meeting components. Source instructors are retained for reference and are not converted into approved assignments or assumed qualifications. Faculty teaching limits start at zero until the scheduler confirms them.

The spreadsheet column `Maximum Credits` is zero on most rows. The user-supplied CS course PDF now takes precedence: `src/data/course-credits.json` supplies 87 catalog entries, matching 45 of the currently offered 62 courses. Variable-credit courses use the maximum in their listed range, as requested by the user. Explicit catalog zeroes are known zero-credit courses; the 17 offerings absent from the PDF stay unknown. Built-in entries are read-only in Course settings. See [credit details](CREDITS.md). Existing saved preferences and assignments are retained when catalog credits are applied; affected assignments are flagged for review.

## Source and normalization

The prepared dataset comes from `EXPORT_20261115_170222.xlsx`, worksheet `Data`, with source rows 2–287. The original workbook is not modified or shipped with the app. The derived JSON retains the input filename, worksheet, SHA-256, row references, official package IDs, component IDs, instructor names, rooms, times, and date ranges. Enrollment and wait-list data are not included.

- `Event Package ID` identifies a section within its semester.
- Repeated package IDs represent components such as lecture and laboratory, not duplicate sections.
- Each component retains its room and date range; Monday lecture and lab meetings are both kept.
- Section-specific special-topic titles are preserved even when a course has several topic titles.
- Blank day flags plus midnight placeholders mean arranged/unscheduled, not a real midnight class. These offerings remain visible but are excluded from fixed-time assignments.
- Source capacities, including zero, are retained without fabricated defaults.
- Instructor names establish roster entries only. Qualifications, teaching limits, preferences, and assignment approvals are separate planning data.

## Preparing a later semester

A maintainer prepares each semester's own reviewed dataset before release. Do not copy Spring 2027 times into a later semester.

The included preparation script uses a typed, read-only `openpyxl` reader. Its current profile explicitly validates Spring 2027 dates and the supplied export layout:

```sh
python scripts/prepare-uk-catalog.py SOURCE.xlsx src/data/spring-2027.json
```

For another term, update the preparation profile to its verified semester dates and add a distinct dataset to `PREPARED_CATALOGS` in `src/prepared.ts`. Register only verified datasets. `LocalAdapter.listTerms()` lists those prepared terms, and loading an unregistered term is rejected. The app requires no user action to populate a newly registered term.

Reconcile row, component, section, course, and instructor counts; review missing credits, source capacities, title variations, and unscheduled components. Run the rule/build/browser checks after updating a dataset. The original file remains outside the repository; retain source provenance according to the project's data-sharing policy.

## Persistence and limits

Planning changes use the `facultyplan.uk.v1` namespace. Earlier `facultyplan.demo.v1` experiments are kept intact and do not override the real starting catalog. Confirmed credits, faculty settings, preferences, approvals, and audit events persist on the current browser origin. Reload applies new configured credit values to existing saved planning data without clearing preferences or assignments. The upgrade changes the state revision and records its source in history, preventing stale approvals from using outdated credit hours. Reset planning separately restores the selected prepared catalog and clears its local changes.

Prepared meetings are authoritative reference data in this prototype. View their details without rewriting the component structure through a single-window editor. Data corrections and later source snapshots are prepared ahead of release. A future hosted backend should store prepared offerings centrally and serve role-scoped data; this local version is not a shared database or an automatic university integration.

Internal parser and command tests from the earlier import prototype remain available for future backend ingestion, but there is no user-facing upload workflow. See `docs/DEMO.md` for the AWS implementation gate.
