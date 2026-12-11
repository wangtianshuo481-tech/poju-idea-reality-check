# Milestone 5 — Personal context and task-local tutoring

Prepared 2026-11-18 (Asia/Tokyo) from the deployed v18 baseline `6a9d0fc437a3107eadcf2871bcf266f18a418cd7`.

The student can ask about the current step while continuing to work in the existing task. The feature uses the installed, fixed Skill version, authorized source excerpts and the student's own context. It does not add another global chat destination or regenerate the catalogue.

## Delivered behavior

- At a Skill's learning entry or within an existing task, students may state their goal, starting point, constraints and available minutes. These are optional self-descriptions, not inferred identity or assessed ability. Saving or clearing them affects subsequent questions, never historical records or completion criteria.
- **问这一步** is embedded below the current work and feedback. Input is bounded to that step, up to two recent submissions, up to three relevant previous replies and authorized excerpts. The unsent editor draft is attached only when the student selects it. Questions and attached drafts are not submitted as work.
- Independent practice requires explicit acknowledgement before asking for AI help. An accepted request records platform assistance in the existing teaching snapshot; a reply never grades, submits, completes or lowers the standard. Asking for help pins the original step during a version upgrade, including before a first submission.
- Questions retain their original context, step identity, source revisions and selected draft. Proposed quotations must match supplied text; a foreign or invented quotation rejects the whole reply. Exact matching establishes textual provenance only, not factual accuracy, timeliness or learning efficacy.
- Sources and current method permissions are rechecked before processing and adoption, and again before reading or exporting replies. Deleted, changed or revoked material causes derived replies and source titles to be withheld. General account backups also withhold replies derived from shared teacher copies.
- Private questions stay in the student's space. The teacher receives only the pre-existing assistance snapshot with work the student explicitly hands in. No new teacher access to private questions or drafts is introduced.
- There is one pending question per step. Version checks, an idempotency key and a frozen request body preserve the original operation across double clicks, lost acknowledgements and refreshes. Browser recovery data is separated by account, real/example space, plan and step, with a seven-day retention limit.
- Jobs use the existing model provider, lease/checkpoint runner and usage ledger. A successful question request or read may resume only the already requested job for that trusted owner and question. No global tick, unrelated job or newly charged operation is started by reading the history. Existing scheduled processing remains available.
- Missing model configuration, price or budget is explicit. An unknown provider outcome keeps its usage reservation and blocks another question on that step; it is not automatically resent. Cancellation stops later processing and does not promise a refund. Restoring unfinished questions from a backup marks them stopped and never restarts paid work.
- A separate Markdown export contains the student's questions, chosen drafts and visible replies. It asks the student to check the contents before external sharing. Fixed example replies and export labels follow the selected language; authored text remains as written.
- All 68 new interface, error, example and export keys are covered in the existing 24 selectable languages. The language picker, remembered choice and Arabic direction are retained.

## Validation

Tests use isolated SQLite with the D1 parameter limit, synthetic accounts and injected provider responses. Production data writes, external contacts, real provider calls and paid evaluations: **0**. Test model-call counts refer only to injected synthetic replies.

| Focused suite | Assertions | Scope |
| --- | ---: | --- |
| `scripts/b52/tutor-test.mjs` | 61 | Actual handlers, queue, ledger, immutable context, selected drafts, independent acknowledgement, exact citations, permissions, unknown outcomes, cancellation, upgrade, hand-in evidence and safe restoration; 7 synthetic calls |
| `scripts/b52/tutor-ui-test.mjs` | 29 | Actual component event handlers in an isolated hook harness; double-click protection, frozen body/key across refresh, explicit draft selection, independent acknowledgement and unavailable states |
| `scripts/b52/tutor-runtime-test.mjs` | 18 | Actual client cache scoping, owner/target/kind-limited resumption, real lease claims and no response-body consumption |
| `scripts/b52/tutor-i18n-test.mjs` | 6,370 | 24 languages, all 68 keys, placeholders, actual lazy locale rendering and authored text preservation |
| `scripts/b33/i18n-test.mjs` | 249 | Existing interface/error coverage; 8,617 catalogue keys |

Passing regressions in this milestone: b18 owner access (702); b34 foundation (98), guide with 35 rendered states (290), skills (263), account import (146), import/publish (204), selves (100), explore/selves (124) and reminders (100); b37 lessons (46) and sharing (58); b38 trial (33); b48 Methodlet import (18); b50 creator intake/client/UI (59/19/24); b51 teaching quality/UI/i18n (72/25/10,741). TypeScript and diff checks pass. The official production build is required before packaging.

Two legacy fixture contracts were maintained rather than counted as initial passes: the foundation suite now acknowledges v17's identical-byte upload recovery and separately rejects different bytes; older SSR API stubs now supply the current client exports. The production upload behavior was not changed by this milestone. SSR and hook-harness checks are not browser automation.

### Verification limits

- Historical b43 teaching acceptance remains blocked by the missing exact source fixture `../docs/Three_Product_Handoff_v3/tests/example-teaching-skill/orders.csv`. It is not counted as passing; no substitute was invented.
- The managed browser preview path requires forwarding that conflicts with this checkout's explicit no-forwarding/no-tunnel rule. No authentication bypass, relay, alternate preview server or expanded access was used. Live authenticated interactions, responsive layout and assistive-technology behavior remain unverified in a real browser.
- No real paid-model answer or real learner outcome was evaluated. Prompt constraints and synthetic cases cannot establish universal tutoring quality, independent mastery or measured improvement. Real use requires the owner's configured model and budget; no secret, price or spending limit was changed.

## Reference mechanisms

The implementation adapts course-grounded tutoring, learner context, staged explanations and self-explanation from official product descriptions. It does not copy branding, private content or claim an institutional relationship.

- Khan Academy: https://blog.khanacademy.org/khan-academys-7-step-approach-to-prompt-engineering-for-khanmigo/
- Coursera Coach: https://blog.coursera.org/announcing-ai-powered-capabilities-enabling-educators-to-use-coursera-coach-to-deliver-interactive-personalized-instruction/
- Canvas conditional learning paths: https://community.instructure.com/en/instructure/kb/articles/660914
- Cloudflare execution limits inform the bounded request-driven job slices: https://developers.cloudflare.com/workers/platform/limits/

## Release invariant

Original Site project identity, owner-only access, trusted identity/allow-list enforcement, D1 binding, source rights, fixed published versions, CAS, operation identity and real usage accounting are preserved. No new Site, catalogue regeneration, automatic faculty endorsement, production migration, secret change, expanded sharing or real paid call is part of this milestone.
