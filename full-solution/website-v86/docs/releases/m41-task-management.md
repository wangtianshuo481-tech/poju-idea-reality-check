# Task management — 2026-11-20

The recent-task sidebar previously only opened records; it had no task management controls. Each recent-task and full-list row now has a menu for renaming, pinning, archiving, restoring, and deleting. Rename and delete have dialogs; reversible organization actions apply directly. Archived tasks remain accessible from a dedicated searchable view. Both lists refresh from acknowledged writes, preserve server pagination and pin ordering, and use the saved display name ahead of a university reference name.

Management is stored separately from execution context. Renaming does not invalidate previous answers, artifacts, source snapshots, or model basis. Deletion requires confirmation, tombstones the owning task root, refuses its ordinary conversation/context/artifact routes, and cancels queued work without deleting shared materials or Skills. Task and guidance-plan identities remain distinct even when imported IDs collide. Existing financial/usage records retain their prior semantics.

A single workspace-level writer retains the original request and acknowledgement recovery after row removal, navigation, or refresh. A conflicting edit can refresh its current version while keeping the user's proposed name. Deleting the current task returns home; deleting another task keeps the current page. Return-to-task links now work for ordinary, guidance, and Japan application routes, including service-status pages. Inner task titles refresh without unmounting the conversation draft.

Verification in this change:

- Task API: 52 checks, including real SQLite transactions, owner/demo separation, CAS, replay, archive restore, 109 paged records, no additional model dispatch after queued deletion, backup checks, and answer/artifact retention after cosmetic renaming.
- Actual React handlers: 35 task-management checks, 97 task-navigation checks, 50 workspace checks, and 79 entry checks.
- Entry rendering: 192 SSR states across 24 languages, 4,965 checks. Task-management vocabulary: 44 keys, 24 languages, 3,192 checks.
- Existing task history (112 records / three pages), continuation, context (65), artifact lifecycle (58), backup validation (153), method journey, guidance, and access-control checks were also exercised.
- Browser: actual application components and real API handlers with a disposable in-memory database. Verified school-task rename, pin ordering, archive/restore, name search, delete cancellation, current-task deletion returning home, and a 390px iframe navigation/menu. This is responsive browser QA, not physical-phone or first-time-human usability evidence.
- Network acknowledgement recovery is covered by handler/API tests. The browser disconnection fixture did not reproduce a lost acknowledgement, so no browser recovery claim is made.

The previous publication's 2,257 immutable client assets are retained byte for byte. The bounded capture allowance rises from 2,250 to 2,350; provenance is rebased to the verified complete v77 archive without dropping older retained assets. Original Skill/source files, IDs, catalogue data, pricing, and owner-only audience are unchanged. No production task was renamed, archived, or deleted during testing. Production publication and final build evidence are recorded in the release receipt after completion.
