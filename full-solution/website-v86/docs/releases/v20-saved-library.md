# Milestone 6 — Find, save, organize and continue

Prepared 2026-11-18 (Asia/Tokyo) from v19 source `95c02e873c05f4712e69ecae08bb869c596e6557`.

Students can keep university, laboratory and faculty references alongside executable teaching Skills and received teacher shares in **Skill 库 → 我的收藏**. Saving is separate from installation, permission grants and starting a task. Original catalogue records, published versions and student work remain in place.

## Delivered behavior

- Save controls are available beside university/lab/faculty results, published teaching versions, received active shares, installed versions, learning entries and the free Poju Skill. One workspace index supplies saved status to result cards; a browser focus refresh updates it without one status request per card.
- Saved items live in the authenticated account, with real and example spaces separated. A deterministic identity keeps one saved record per entity or version. Repeating a save, including with a later reference revision, retains the revision first selected. Removing and explicitly saving again can select a new revision.
- **我的收藏** offers named collections, multiple collections per item, private notes, pinning, title/note search, type filters, clear filters, sorting and stable pagination. The types distinguish reference cards, guided teaching Skills and teacher shares.
- Collections can be created, renamed and deleted. Equivalent normalized names do not create duplicate groups. Deleting a collection preserves its items and notes; items without another live collection appear under **未分组**. Removing a saved item separately explains and deletes that item's private note, while preserving original content and tasks.
- Items link to their fixed learning/reference entry and, when available, an existing own task. Active work is preferred, then paused work, then completed work. Reference continuation matches the selected revision; teacher-share continuation matches its own recipient copy. Trials and another account's plans are excluded. A read or save never creates a plan or invokes a model.
- Teacher access is rechecked through existing recipient grants and the original version. Revoked, expired, disabled or missing content does not expose cached source titles or continuation actions. The student's own notes remain editable. General account backups omit teacher-derived title indexes and do not transfer teacher permissions on restoration.
- Every mutation requires an operation key. Annotation, rename and removal use CAS versions; collection and source-version guards are checked inside the transaction. A lost acknowledgement preserves the original operation, body and version in account/space-scoped browser storage, with an explicit confirmation action and no automatic resend. Pending names, notes and selected groups are shown from that original request after refresh.
- Unsent note drafts and pending-operation recovery are kept locally for at most seven days. Server-saved notes and organization are included in account export/restore. Restoration validates record shape, canonical identity, duplicate targets/names, and capacity; it never recreates source access or paid jobs.
- Limits are 2,000 saved items, 40 collections, 12 collection memberships per item and 2,000 characters per note. Queries resolve only one bounded page of source records. The collection editor shows its full capacity and disables another creation when full.
- All 76 new interface, error and backup-validation keys are provided in all existing 24 selectable languages, including Arabic direction. Authored titles, group names and notes remain as written. Private notes are rendered as text rather than executable markup.

## Validation

All data and identities are synthetic in isolated SQLite/D1-shaped storage. New workflow real model calls, external network requests and production student-data writes: **0**. Regression suites' model replies are injected synthetic responses.

| Focused suite | Checks | Scope |
| --- | ---: | --- |
| `scripts/b53/saved-library-test.mjs` | 75 | Actual handlers, idempotency, CAS, source/collection race guards, owner/demo isolation, pinned revisions, all reference types, private notes, continuation, share revocation, backup/restore, limits and pagination |
| `scripts/b53/saved-library-ui-test.mjs` | 32 | Actual components and mutation hook in a synthetic hook/transport harness; rapid clicks, original pending request across refresh, visible recovery data, removal consequences, note privacy, collection capacity and search controls |
| `scripts/b53/saved-library-render-test.mjs` | 243 | 72 real React server renders across 24 languages: available, unavailable and empty states; original text escaping, own continuation and English interface coverage |
| `scripts/b53/saved-library-i18n-test.mjs` | 7,114 | Exact 76-key coverage and placeholders, actual lazy locale loading and authored-text preservation in 24 languages |
| `scripts/b33/i18n-test.mjs` | 249 | Existing interface/error coverage; 8,693 catalogue keys |

Passing regressions: b18 owner-access policy (734); b34 foundation (98), skills (263, full host), guide (290, 35 rendered states), selves (100), import/publish (204), account import (146); b37 lessons/sharing (46/58); b50 creator intake/client/UI (59/19/24); b51 teaching quality/UI/i18n (72/25/10,741); b52 tutoring API/UI/runtime/i18n (61/29/18/6,370). TypeScript and diff checks pass; the official production build is required before packaging.

The tutoring component harness now supplies the independent save-control stub when testing lesson-start recovery. Its original assertions remain in place; save behavior has its own actual-component tests above. No regression assertion was removed.

### Verification limits

- Hook harnesses and React server rendering do not verify browser layout, focus movement, assistive technology, actual device changes or signed-in production interactions. The existing managed-preview forwarding conflict with the repository's no-tunnel/no-forwarding contract remains; no relay, alternate browser runner or authentication bypass was used.
- The historical b43 teaching-acceptance fixture `../docs/Three_Product_Handoff_v3/tests/example-teaching-skill/orders.csv` remains unavailable and is not counted as passing. No substitute source was invented.
- Source accuracy, full national faculty coverage, real-model tutoring quality and real student outcomes are not established by these tests. Saved source revisions keep their existing provenance and limitations. No new faculty Skill was fabricated from a name or collection action.

## Mature-product mechanisms reviewed

- Zotero's collections model: one item can belong to multiple collections without duplication; deleting a collection preserves its items; unfiled items remain accessible. The implementation adapts these organization mechanics to private Skill/reference bookmarks. https://www.zotero.org/support/collections_and_tags
- GitHub's saved-star workflow: save next to an item, return through one saved list, organize into lists, and search/sort there. Source visibility remains permission-dependent. This implementation uses private account collections and the existing task-entry flows. https://docs.github.com/en/get-started/exploring-projects-on-github/saving-repositories-with-stars

## Release invariant

Same original Site and owner-only audience, trusted identity/allow-list enforcement, D1 binding, frozen published versions, rights, CAS, operation identities and real usage accounting. No new Site, database migration, runtime secret/price/budget change, catalogue regeneration, external message or paid model invocation is part of this milestone.
