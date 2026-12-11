# Milestone 7 — Combine fixed Skills into a learning path

Prepared 2026-11-18 (Asia/Tokyo) from v20 source `178a0251758e3fb469a1acc3eb2eb862739b6bc4`.

Students can organize their saved executable Skills into one personal path, start a stage with explicit entry and permission choices, or link matching work they already own. This closes the gap between a saved library and several otherwise independent learning tasks. It does not generate a curriculum from reference cards or claim that task completion proves mastery.

## Delivered behavior

- Entry points: **我的任务 → 我的学习路线**, the workspace home shortcut, and **我的收藏 → 组合学习路线**. Paths, stages and task return links stay in the existing workspace navigation and preserve the selected language.
- A path has a personal title, goal, ordered or flexible mode, and up to 12 stages. The picker searches and filters the saved executable versions and received teacher shares, with pagination, explicit selection, ordering and removal. University/lab/faculty reference cards remain reference material; collecting a name never turns it into a teacher-authored executable Skill.
- Every stage retains its selected fixed version or recipient share. The learner can change the path's order, personal notes and stage membership, append further saved Skills, pause/resume or archive the route. These operations do not rewrite the Skill, existing work or the author's completion checks. Removing or unlinking a stage preserves its task and work.
- Creating a path starts no tasks, grants no tools and invokes no model. Starting an individual stage explicitly selects an offered learning entry, confirms the tools and may add task-local learner context. Existing direct/shared start flows perform their original validation. Task creation and the path's task link commit atomically; path, source and prior-task read/version guards prevent races from leaving a new orphan task.
- A lost acknowledgement retains its original key, body and CAS version. Refresh never automatically resends it. Confirmation replays that operation rather than creating another task. Pending choices stay visible even if source entries, permissions or task candidate lists have changed. Drafts and recovery data are separated by authenticated account and real/example space and kept locally for at most seven days.
- In ordered mode, new later-stage tasks require each preceding stage's actual completed task or an explicit skip with a reason. A failed work check or a completed step alone does not count as a completed task. Skips are counted separately. Flexible mode allows a different order. Existing matching work can be associated without creating a copy; trial, foreign, archived-candidate and different-version tasks are excluded.
- Progress comes from the learner's current matching task records. Both the list and detail verify the fixed source version. The bounded list query batches task-state matching; detail resolves at most 12 sources. Candidate selection is limited to 20 matching own tasks. There are at most 100 paths per account, including archived paths.
- Teacher grants and original source state are rechecked. Revoked or disabled content no longer supplies cached teacher metadata or an active continuation action. Existing own task records remain accessible for review under their existing backend checks. No path operation shares a student's work with the teacher or another Skill.
- Markdown export contains the route's current visible source metadata, personal goal, notes, progress states and skip reasons. It does not export course materials or tutoring history. Account backups redact teacher-derived title indexes; restoration validates path shape/capacity and keeps task links only when the retained own plan and source-matching step exist. Restoration grants no source rights, starts no task and schedules no paid work.
- All 97 new interface, error, export and backup-validation keys are covered in the existing 24 selectable languages, including Arabic direction. User-authored goals, titles and notes remain as written and render as escaped text.

## Validation

All accounts and data are synthetic in isolated SQLite/D1-shaped storage. New workflow real provider calls, external network requests and production student-data writes: **0**. Existing regression suites use injected synthetic model replies where relevant.

| Focused suite | Checks | Scope |
| --- | ---: | --- |
| `scripts/b54/learning-path-test.mjs` | 73 | Actual handlers; ordered task gating and completion, skip distinction, matching old work, owner/demo isolation, idempotency, atomic linkage and path/source/predecessor races, original shared start, revocation, export/restore and capacity |
| `scripts/b54/learning-path-ui-test.mjs` | 47 | Actual components and mutation hook in a synthetic hook/transport harness; selection/reordering, explicit permission, rapid clicks, original operation and visible choices across refresh, stale editor CAS, stage skip and existing-task association |
| `scripts/b54/learning-path-render-test.mjs` | 439 | 168 real React server renders in 24 languages: populated/empty lists, existing work, unavailable source, locked/skipped stages, explicit start and editor; authored text escaping and English UI coverage |
| `scripts/b54/learning-path-i18n-test.mjs` | 9,067 | Exact 97-key locale coverage and placeholders, real selected-locale loading, original authored text and Arabic direction |
| `scripts/b33/i18n-test.mjs` | 249 | Existing interface/error coverage; 8,790 catalogue keys |

All 25 regression suites passed: b18 owner-access policy (782); b34 foundation (98), skills (263, full host), guide (290, 35 rendered states), selves (100), import/publish (204), account import (146); b37 lessons/sharing (46/58); b38 trial (33); b48 Methodlet import (18); b50 creator intake/client/UI (59/19/24); b51 teaching quality/UI/i18n (72/25/10,741); b52 tutoring API/UI/runtime/i18n (61/29/18/6,370); b53 saved-library API/UI/render/i18n (75/32/243/7,114). TypeScript and diff checks pass. The official production build must pass before packaging and publication; exact resulting source/deployment IDs are recorded in the parent work log.

### Verification limits

- Component-hook harnesses and React server rendering do not verify live authenticated browser interactions, layout, focus, assistive technology or physical devices. The existing managed-preview forwarding conflict with the repository's no-tunnel/no-forwarding contract remains. No relay, alternate browser runner or authentication bypass was used.
- The exact historical b43 fixture `../docs/Three_Product_Handoff_v3/tests/example-teaching-skill/orders.csv` remains unavailable and is not counted as passing. No replacement evidence was invented.
- These checks do not establish real-model tutoring quality, learner improvement, mastery, full national faculty coverage or satisfaction across real student types. This milestone does not regenerate the catalogue or fabricate faculty-endorsed Skills.

## Mature-product mechanisms reviewed

- Moodle's conditional access and activity-completion model informed explicit ordering conditions for starting new stage tasks. Actual own-task completion and explicit skip remain distinct here. https://docs.moodle.org/502/en/Restrict_access_settings and https://docs.moodle.org/500/en/Using_restrict_access
- Coursera's learning-path organization informed combining several existing learning items around a goal, with an ordered or flexible progression. This implementation stays within the learner's saved fixed Skill versions and permissions. https://www.coursera.org/enterprise/customized-learning and https://www.coursera.support/s/article/learner-000002219?language=en_US

## Release invariant

Same original Site and owner-only audience, trusted identity/allow-list checks on all 12 added endpoints, D1 binding, frozen teaching versions, ownership, source rights, CAS, operation identities and real usage accounting. No new Site, database migration, runtime secret/price/budget change, external message, paid provider invocation, production student-data write or audience expansion is part of this milestone.
