# Milestone 8 — One inbox for submitted work and teacher feedback

Prepared 2026-11-18 (Asia/Tokyo) from v21 source `88efe9e729f2ade16bbec89e9211351dc692501f`.

Creators can review explicitly submitted learner work across their fixed Skill versions in **创作台 → 作品收件箱**. This connects the existing share, learner task, explicit hand-in and teacher-return records through one paginated queue and a focused review page. Student navigation and original published versions remain in place.

## Delivered behavior

- The inbox separates **待评阅**, **已发回反馈** and all received work. Filters cover teaching Skill, exact fixed version, submitted learner identifier/Skill title/instruction search, receipt-time order and pagination. Opening a work item and returning preserve the applied queue filters in the same workspace. Creator routing resolves the inbox before generic Skill-ID routes. The existing per-Skill work view also links to its filtered inbox.
- Counts cover received snapshots only. Unique learners are counted from the owners of those snapshots; no unsubmitted task, draft, private note or tutoring conversation enters this view. Counts reflect applied Skill/version/search filters and distinguish feedback returned from a grade or learning outcome. There is no assumed enrolment or missing-work denominator.
- Queries authorize the addressed teacher against their own nondeleted original teaching version, a live explicitly sent hand-in and its exact attempt identity. Another teacher's versions, received shared copies, example-space records and deleted hand-ins are excluded. The summary page resolves 20 items at a time without preloading full artifacts. Version choices list at most 500 recently received versions and disclose truncation; other received records remain searchable/paginated. Offset is bounded to 10,000.
- Detail reuses the existing submitted-work renderer: original artifact fields, instruction, fixed teaching version, the criteria and feedback captured at hand-in, and any submitted teaching-support evidence. Later private revisions or help requests do not alter that snapshot. A known authorization/not-found response hides stale student work already in client state.
- The teacher writes feedback for the whole submission or an exact received artifact field. Feedback is previewed before the explicit return action. It is limited to 2,000 characters and does not automatically grade, complete, reopen or edit the learner's task. The learner sees it on the exact original attempt through the existing teacher-review receipt. A new submitted revision receives its own review; canonical returned feedback cannot be overwritten.
- Both old and new review entries use the same canonical immutable review record. The new return endpoint requires an operation key and the original hand-in revision. The source version and hand-in are guarded in the write transaction. Concurrent identical returns, lost acknowledgements and later confirmation reuse the canonical response. A changed body under the same key, another recipient, an unrelated field or a stale revision is refused.
- Unsent feedback drafts and unknown-send recovery are scoped by account, real/example space, teaching version and hand-in. They remain in the current browser for at most seven days. Refresh never automatically resends a return. The original comment, selected field and CAS revision stay visible during explicit confirmation, including when current fields change or the source cannot be reloaded. Another account/example space does not adopt those drafts. Canonical returned feedback is read-only.
- Previously addressed submissions remain reviewable after the teaching grant expires or is revoked, as in the existing hand-in flow. That does not authorize later private work. Deleting the addressed hand-in or author's version removes inbox visibility. No Site audience change, automatic email or external contact is introduced.
- All 57 new UI/error keys are implemented in the existing 24 selectable languages. Authored teaching titles, student work and teacher comments remain as written and render as escaped text. CSS uses the existing visual system, logical borders and a responsive list/detail layout.

## Validation

All identities and data are synthetic in isolated SQLite/D1-shaped storage. Real provider calls, external network requests and production learner-data writes for implementation/testing: **0**. No real teacher response was sent through the production Site.

| Focused suite | Checks | Scope |
| --- | ---: | --- |
| `scripts/b55/teaching-inbox-test.mjs` | 66 | Real share/start/attempt/hand-in/return handlers; no unsubmitted activity exposure; teacher/learner/version/demo isolation; filters/counts; fixed snapshots; exact learner receipt; duplicate/concurrent/lost-ack returns; immutable old/new entry compatibility; deletion race; bounded stable pagination |
| `scripts/b55/teaching-inbox-ui-test.mjs` | 37 | Actual components and mutation hook with synthetic transport/storage; preview separate from send, field-targeted original body, rapid confirmation, frozen unknown requests across refresh, changed/unavailable source, account/demo/TTL drafts, stale CAS, canonical read-only feedback, queue filters and stale snapshot suppression |
| `scripts/b55/teaching-inbox-render-test.mjs` | 392 | 144 real React server renders over 24 languages plus two actual creator-router renders; populated/empty inbox, real reused artifact renderer, pending/returned/missing states, original text escaping, English UI coverage and correct inbox route precedence |
| `scripts/b55/teaching-inbox-i18n-test.mjs` | 5,347 | Exact 57-key coverage, placeholders, selected-locale lazy loading, authored text preservation and Arabic direction |
| `scripts/b33/i18n-test.mjs` | 249 | Existing interface/error coverage; 8,847 catalogue keys |

All 29 regression suites passed: b33 language checks above; b18 owner-access (791); b34 foundation (98), skills (263, full host), guide (290/35 rendered states), selves (100), account import (146), import/publish (204); b37 lesson/share (46/58); b48 student/teacher flow (100); b50 creator intake/client/UI (59/19/24); b51 teaching quality/UI/i18n (72/25/10,741); b52 tutoring API/UI/runtime/i18n (61/29/18/6,370); b53 saved-library API/UI/render/i18n (75/32/243/7,114); b54 learning-path API/UI/render/i18n (73/47/439/9,067). TypeScript and diff checks pass. The official production build is required before packaging; exact resulting source/deployment IDs are recorded in the parent work log after native publication.

### Verification limits

- Synthetic handlers, hook harnesses and React SSR do not verify signed-in live browser behavior, layout, focus, assistive technology or physical devices. The repository's no-forwarding/no-tunnel rule still prevents the managed-preview relay workflow. No alternate browser runner, relay or auth bypass was used.
- The exact old b43 `../docs/Three_Product_Handoff_v3/tests/example-teaching-skill/orders.csv` fixture remains unavailable and is not counted as passing.
- This release does not establish real student outcomes, teacher workload reduction, model quality, all-faculty coverage or universal customer satisfaction. Existing source coverage and Skill-production limitations are unchanged.

## Mature-product mechanisms reviewed

- Google Classroom: one overview across classes, status filters and explicit return of feedback. Adopted the queue/filter/return mechanics, with only learner-explicit hand-ins visible here and no invented missing-work status or grade. https://support.google.com/edu/classroom/answer/9157286?hl=en and https://support.google.com/edu/classroom/answer/6020294?hl=en
- Canvas SpeedGrader: inspect a learner's submission, rubric and comments together. Reused the existing fixed-submission/criteria renderer and added a separate preview/return action. No branding, course material or point system was copied. https://community.instructure.com/en/instructure/kb/articles/662775-what-is-speedgrader

## Release invariant

Same original Site and owner-only audience, trusted identity/allow-list enforcement on all three new endpoints, frozen original versions, account/space isolation, authored work, source/recipient rights, atomic CAS, operation identity and real usage. No new Site, migration, runtime secret/price/budget change, catalogue regeneration, real-model invocation, production student-data write, automatic email or audience expansion.
