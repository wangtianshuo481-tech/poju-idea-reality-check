# v26 — Complete catalogue reading and pagination

Date: 2026-11-18 (Asia/Tokyo). Prior source ca83d2efbb18cc9be3314b7fd1457e1328a14426 / v25. Same original owner-only Site.

The owner reported seeing only20Skills and screenshot save-conflict errors after Next. Using the connected owner browser on the actual published Site, we confirmed825school records on page1 and reproduced the failure after Next; stats also failed. Twenty was page size, not proof of deletion. No catalogue regeneration, new sample replacement or restoration was needed. The code still contains the full exact catalogue plus checked supplements.

## Delivered behaviour

- Retain existing records, original IDs/revisions/source rights and learner work. Search still uses the full current database; school/lab/directory/faculty categories remain separate.
- Full-library summary reports actual counts, independent of page size. Confirmed page/range/total,20or50items/page,first/previous/next/last and direct page selection appear above and below results.
- A catalogue-only GET hook retains the last successful page of the same exact filter/account/space/language while loading or after read failure. New filters and identity changes hide unrelated results immediately.18-second real timeout aborts request. Superseded/unmounted requests abort and late responses cannot overwrite current results. There are no fake progress delays or automatic write retries.
- Navigation locks synchronous repeated clicks, disables while loading, uses confirmed response offsets/limits, preserves submitted filters rather than typing in progress, and explicitly reloads an unchanged failed target. Failed page-size requests retain the confirmed size and aligned offsets.
- Catalogue read errors stay in place rather than triggering two auto-scroll/focus jumps. Auth/validation errors remain actionable. Unexpected GET /ref failures return safe503read-unavailable messages; unknown writes retain their original409/recovery contract.
- Nine new messages cover all24existing languages through an independent catalogue-read shard. No language changes or first-entry screen added.

## Server foundation

Search previously called individual itemView for every card (44queries/20cards,104queries/50cards in isolated full-catalogue measurements, plus outer request work). List enrichment now performs bulk school/successor lookups and grouped lab/directory counts. Lab peer projections are scoped to selected school codes and directory keys and retain duplicate-name detail. At50items a warm school search is5reads and lab/directory6reads, independent of card count; actual individual detail/history remains unchanged.

Stats previously did repeated facet scans and a school-by-lab correlated existence query. One compact active identity/facet projection now feeds all counts and school-with-labs relationships, plus existing exact faculty summary. Warm isolated stats takes7database reads; one run was50ms versus prior isolated5.4s. These timings describe the local fixture, not an advertised latency guarantee. Cold roster installation remains separate guarded additive work.

Cloudflare documents request-level D1 query limits and Worker resource constraints: https://developers.cloudflare.com/d1/platform/limits/ and https://developers.cloudflare.com/workers/platform/limits/ . The excessive query fanout is directly measured; the precise production exception is not observable from the sanitized error and was not claimed as proven. Native runtime settings/budget were unchanged.

## Verification

New b59 tests: full exact7266revision fixture plus original supplements; all825schools/5861labs/105directories enumerated in50-item pages, stable totals/no duplicate or missing IDs, detail parity and bounded per-request query budget;449checks. Actual catalogue hook VM19checks covers retained pages, exact retry, race/cancellation, filter/account/space/language isolation and timeout. Actual Finder pager VM7checks covers double click, failed size, same-path retry and unfinished search text. Actual React SSR72renders across24languages covers counts/range/loading/failure/source escaping and all new locale keys. Retained53regression suites, TypeScript,diffcheck and official build also run for release; final exact results recorded in parent WORKLOG.

The old roster-coverage test's injected failure is GET, so its expected status changed from409write conflict to503read unavailable. No transactional atomicity assertion was removed. SSR test uses exact locale number formatting (Italian can omit thousands separator at4digits); official Japanese prefecture names remain original even in English UI. No real provider call, new model job, migration, real learner-data write, audience expansion or secret/price change.

Actual browser verification and exact published version are recorded after native release. Local API/SSR evidence alone does not establish real student outcomes, national completeness or every visual/device/accessibility state. Missing historical b43orders.csv fixture remains missing and uncounted.
