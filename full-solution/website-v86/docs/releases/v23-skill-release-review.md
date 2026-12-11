# Milestone 9 — Review exact Skill changes before publication

Prepared 2026-11-18 (Asia/Tokyo) from v22 source `b2b32f5a1305a2575e5f2662542b75a2fcf5c166`.

Creators can compare saved teaching content, preview an exact release, record their inspection and publish that reviewed version. **创作台 → Skill → 审阅变更并发布** is the main entry. The existing editor's publication section now leads into this flow; version lists link to comparisons with the current draft. Published content, student work and learning paths remain pinned to their original versions.

## Delivered behavior

- Compare the saved draft with the latest or another own fixed version, two own historical versions, or an explicit first-publication baseline. Stable item IDs align steps, rubric items, materials and test cases. Reordering is separate from added/removed content. Version labels and release notes are recorded separately rather than counted as teaching-content changes.
- The change view covers identity/title/author/licence, learner goals and prerequisites, human escalation, inputs, step instructions/deliverables/checks/transitions/support/sources, rubric, teaching entries/design, tests, materials, permissions and visibility. It shows before/after values, section/text filters, added/removed/modified counts and deterministic attention flags. Flags describe changed structure, criteria, source or permissions; they are not quality scores or claims of semantic compatibility or teaching improvement.
- The comparison uses the same publication projection as the actual publisher. Unshareable/unclear-rights material and source quotes are excluded and listed. Source sharing is matched by material ID, correcting the former title-based match: a permitted material can no longer authorize a different private quote merely because both have the same title. The author draft itself is preserved.
- Publication preview binds the latest baseline, saved draft revision/hash, current referenced material record states, projected content and exact version/changelog/visibility/recipient/risk options. Its content fingerprint matches the actual published content. Preview is read-only: it creates no version, review, grant, installation or model task.
- After inspecting the preview, the author explicitly checks a review statement and records a personal note. The server stores an immutable, account-owned audit receipt for that exact comparison/request. The review does not replace existing schema, current test, source, author, licence or permission gates. A matching server receipt is found again when the author explicitly previews unchanged content after refresh.
- The main UI publishes only after a matching review and passing existing checks. Changing options clears the displayed preview/review; an independently changed source state detected on refresh also invalidates it. The server recomputes the receipt binding before publication. Draft, baseline, material or option changes require a fresh preview. Skill CAS, baseline/material guards and the saved audit record are checked in the atomic publication transaction. Material pins are also captured before the original gates for legacy publication calls.
- A publication retains its exact review metadata in the creator's version history. Recipient copies do not expose the author's review account metadata. Account restoration removes imported review markers and never recreates audit approval. Earlier API clients may still use the original publication endpoint without the optional review ID; all its existing gates remain. The new main UI uses the reviewed path, and a supplied review ID is always validated.
- Unknown review/publication acknowledgements keep the original operation key, body, draft hash, version and review identity in account/space/Skill-scoped browser storage. Refresh never resends them automatically. Explicit confirmation remains possible even if the current draft cannot be opened. Rapid clicks cannot create duplicate operations or versions. Draft notes/options are retained locally for at most seven days, and recipient editing preserves unfinished newlines.
- Publishing never automatically migrates student tasks, submitted work, learner guidance or paths. The new release and previous versions remain separately inspectable. No student's private work is read to generate author-facing change statistics.
- Change records can be downloaded as structured JSON, including selected-language system messages/exclusion reasons and untouched authored differences. No file is sent externally. All 97 new UI/error keys are covered in the existing 24 selectable languages, with existing Arabic direction and authored-text escaping. The normal supported-permission flow does not display an irrelevant unsupported-permission acknowledgement.

## Validation

All identities/data are synthetic in isolated SQLite/D1-shaped storage. Real provider calls, external network requests and production student-data writes: **0**. Two fixture imports enqueue their existing local material-text parsers; release operations add no queue jobs or paid usage.

| Focused suite | Checks | Scope |
| --- | ---: | --- |
| `scripts/b56/skill-release-test.mjs` | 62 | Actual preview/review/publication; same-title source isolation; stable-ID reorder; exact projected fingerprints; original author/test gates; account/demo/Skill isolation; concurrent and lost-ack operations; fixed student tasks; option/draft/source/baseline changes and races; immutable versions; backup marker sanitization |
| `scripts/b56/skill-release-ui-test.mjs` | 32 | Actual components and mutation hook in synthetic transport/storage; separate read-only preview; explicit review note/check; recipient newlines; rapid clicks; original pending bodies across refresh/unavailable draft; account/demo isolation; option/source invalidation; failed-gate publication disabled |
| `scripts/b56/skill-release-render-test.mjs` | 414 | 168 real React server renders in 24 languages plus one actual creator-router render; draft/first/history/unchanged/unavailable states, existing editor handoff, selected-language downloads, authored text/enum-like word preservation and escaping |
| `scripts/b56/skill-release-i18n-test.mjs` | 9,065 | Exact 97-key coverage and placeholders, actual selected-locale lazy loading, authored text and Arabic direction. Italian/Spanish `No` are explicitly allowed as valid native words shared with English; all other fallback checks remain |
| `scripts/b33/i18n-test.mjs` | 249 | Existing interface/error coverage; 8,944 catalogue keys |

All 33 regression suites passed: b33 above; b18 owner-access (800); b34 foundation (98), skills (263/full host), guide (290/35 rendered states), selves (100), account import (146), import/publish (204); b37 lesson/share (46/58); b48 student/teacher flow (100); b50 creator intake/client/UI (59/19/24); b51 teaching quality/UI/i18n (72/25/10,741); b52 tutoring API/UI/runtime/i18n (61/29/18/6,370); b53 saved-library API/UI/render/i18n (75/32/243/7,114); b54 learning-path API/UI/render/i18n (73/47/439/9,067); b55 teaching-inbox API/UI/render/i18n (66/37/392/5,347). TypeScript and diff checks pass. The official build is required before packaging; exact resulting source/deployment IDs are retained in the parent work log after native publication.

### Verification limits

- Synthetic flows, hook harnesses and React SSR do not verify signed-in live browser interaction, layout, focus, assistive technology or physical devices. The existing managed-preview forwarding conflict with the repository's no-tunnel/no-forwarding contract remains. No alternate browser runner, relay or authentication bypass was used.
- The exact historical b43 `../docs/Three_Product_Handoff_v3/tests/example-teaching-skill/orders.csv` fixture remains missing and is not counted as passing.
- A saved change review proves only that this account explicitly confirmed this comparison. It does not verify teaching effectiveness, institutional endorsement, real-model quality, full faculty coverage or real customer satisfaction. Existing evidence/coverage limitations remain.

## Mature-product mechanisms reviewed

- GitHub comparison: choose a baseline and target and inspect the actual changes. Adapted to fixed Skill content and creator-readable before/after sections, with immutable baseline identities. https://docs.github.com/en/pull-requests/how-tos/commit-changes/comparing-commits
- Notion version history: inspect saved versions and preview a consequential content change. Adopted the preview/history mechanism; no destructive restore or overwriting of a published Skill/student work is introduced. https://www.notion.com/help/duplicate-delete-and-restore-content

## Release invariant

Same original Site and owner-only audience, trusted identity/allow-list on all three new endpoints, original author/source/permission checks, fixed versions, authored work, CAS/operations and actual usage accounting. No new Site, database migration, catalogue regeneration, paid call, runtime secret/price/budget change, production student-data write, external message or audience expansion.
