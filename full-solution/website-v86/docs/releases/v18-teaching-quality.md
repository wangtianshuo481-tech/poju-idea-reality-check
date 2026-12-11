# Milestone 4 — Teaching design, scaffolding and submission evidence

The existing student-first product and catalogue remain in place. Creators can open an existing Skill and choose **指导设计与检查**. Teaching design is optional: existing workflow Skills, sources, versions, work and rules are retained.

## Delivered behavior

- Authors configure advice for offered starting points, designate up to three independent-practice steps, and explain the new material/context. Students choose an offered entry; skipped work is not marked complete.
- Eight preparation checks cover learners/goals, starting points, actions/deliverables, completion criteria, scaffolding, source permission, independent practice and synthetic trial coverage. Findings link to the actual editor sections. There is no fabricated quality score or assertion of measured learning improvement.
- Teaching-enabled publishing checks require current cases for novice, existing-work, incorrect-work and fluent scenarios, plus coverage of every designated independent step. A presence-only check is insufficient for independent practice. Existing author, rights, source, version, permission and failed-case gates remain active.
- AI proposals may include teaching design, but remain AI-derived until author confirmation. Proposed step references are generated deterministically and are not attached automatically to preserved author steps. Author-confirmed teaching and linked steps are not overwritten.
- Student hints/examples are initially redacted on the server and revealed through an explicit versioned, idempotent support request. Independent tasks explain the help record before that request. This never submits work or marks completion.
- Each attempt freezes the help-request context at submission. Later help and later submissions do not alter previous snapshots. A step with requested support keeps its original version during an upgrade, including before a first submission.
- Only work a student explicitly sends to the teacher includes its submission-specific help snapshot. Teachers cannot browse private plans or subsequent assistance. Existing revocation and recipient isolation remain effective.
- Saved content checks can be downloaded with content hash/version. Work exports preserve assistance context. Native JSON import/export keeps teaching metadata; external Skill packages label support records as text-only outside this platform.
- All 115 new interface/error/export text keys are provided in the existing 24 selectable languages. Author-written source content is preserved. Language selection, remembered choice and Arabic direction remain unchanged.

## Validation

All tests use isolated SQLite/D1-shaped storage and synthetic identities. Provider replies used by legacy tests are injected. Real provider calls, external contacts, production data writes and paid evaluations: **0**.

Focused new tests:

- `scripts/b51/quality-test.mjs`: contracts, AI merge integrity, current publication coverage, actual entry advice, server-redacted support, stale versions, idempotent retry, private/demo isolation, wrong/updated work, immutable attempt and teacher hand-in snapshots, revocation, teaching-only upgrade previews, preservation after support, portable packages and localized work exports.
- `scripts/b51/quality-ui-test.mjs`: real component event handlers in an isolated hook harness; controls, explicit removal, double click, unknown-response operation identity, next-level version, disabled support and evidence scope. This is **not browser automation**.
- `scripts/b51/quality-i18n-test.mjs`: 24 languages, exact new-key coverage and placeholders, actual lazy locale rendering, authored text preservation; 10,741 assertions.

Passing legacy regressions: b34 skills, import/publish, studio structure; b37 sharing and learner lesson; b38 trial; b48 Methodlet import/reference Skills; b50 source intake/client/UI; b18 access policy; b33 interface language coverage. TypeScript check and production build are required before the package is deployed.

### Verification limits

- `scripts/b43/teach-accept-test.mjs` cannot complete because the historical source fixture `../docs/Three_Product_Handoff_v3/tests/example-teaching-skill/orders.csv` is absent. A title/content search did not recover the exact attachment. No replacement CSV was invented and this suite is not counted as passing.
- Managed preview requires a relay/forwarding path that conflicts with this checkout's explicit no-tunnel/no-forwarding contract. No preview, tunnel, alternate browser runner or authentication bypass was used. Browser-layout and live authenticated interaction QA remain unverified.
- Configuration checks and synthetic cases do not measure real learner outcomes, independent mastery or improvement. The product and data label this limit explicitly. External assistance is not audited.

## Benchmark mechanisms

The implementation uses staged support, explicit starting points and criterion-specific work checks. Reference material reviewed for those mechanisms includes official Khan Academy/Khanmigo student guidance and Moodle rubrics; it is not an endorsement or identity/authorization claim.

- https://www.khanacademy.org/khan-for-educators/k4e-us-demo/xb78db74671c953a7%3Aget-to-know-khan-academy/xb78db74671c953a7%3Aexplore-the-student-experience/v/working-through-content
- https://docs.moodle.org/500/en/Rubrics

## Release invariant

Original Site project identity, owner-only access, server allow-list enforcement, D1 binding, source ownership, frozen versions, CAS, operation keys and real usage accounting are preserved. No new Site, expanded sharing, catalogue regeneration, production migration, secret change or paid model run is part of this milestone.
