# Built-in course credits

The user supplied `CS(1).pdf`, a 10-page excerpt from the **University of Kentucky 2017–2018 Undergraduate Bulletin**. The app uses the supplied document as requested; it does not claim this is a current university catalog or an automatic university integration.

`src/data/course-credits.json` contains all **87** extracted course entries, preserving the listed range and PDF page. Exact course codes are matched, including `G` suffixes; no equivalence between different codes is assumed.

The user explicitly chose **the maximum for variable-credit ranges**. Examples:

| Course | Catalog credits | App teaching-load credits |
| --- | --- | --- |
| CS 115 | 3 | 3 |
| CS 215 | 4 | 4 |
| CS 275 | 4 | 4 |
| CS 395 | 1–2 | 2 |
| CS 485G | 2–4 | 4 |
| CS 611 | 1–9 | 9 |
| CS 612 | 1–3 | 3 |
| CS 748 | 0 | 0 |
| CS 749 | 0 | 0 |
| CS 767 | 2 | 2 |
| CS 768 | 1–6 | 6 |
| CS 769 | 0–12 | 12 |

Known zero-credit courses are distinct from missing values. A known zero passes credit validation and consumes zero credit-hour capacity; availability, qualification, section status, and conflict checks still apply. A range beginning at zero uses its maximum under the selected policy.

## Coverage of prepared offerings

The supplied PDF matches **45 of 62** currently prepared courses. The following **17** offered courses are absent and are deliberately not assigned invented credit values:

| Subject | Missing course codes |
| --- | --- |
| CS | CS 217, CS 218, CS 263, CS 301, CS 410G, CS 465, CS 509, CS 564, CS 566, CS 628, CS 633, CS 665, CS 757 |
| DS | DS 501, DS 710, DS 711 |
| INF | INF 520 |

These courses retain their existing manually confirmed value if there is one, or remain unknown and blocked for assignment until confirmed. No new offerings are created for catalog entries absent from the semester timetable.

## Existing saved data

`src/credits.ts` applies the configured catalog when the prepared semester is initialized and upgrades earlier saved UK snapshots on load. Upgrades preserve preference records, availability, faculty settings, section identity, approved assignments, and prior history. The upgrade increments the state revision and records one catalog audit event. Repeated loads do not repeat the event.

Changed credit hours can affect an existing teaching load. The overview flags approved assignments that need review; it never silently deletes an approval to fit the new credits. The user can resolve affected assignments through Manage. Concurrent approvals based on an older revision must reload before saving.

Catalog-covered credits are read-only in the UI and rejected by the manual credit-edit command. A future catalog update should modify the configured data and its version, then rerun the checks. Unknown courses retain the manual confirmation form.
