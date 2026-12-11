# v27 — Plus-to-guidance workspace and genuine missing rosters

Date2026-11-18 Asia/Tokyo. Prior source f709cb6ac33937851176a7faa52aa94777fd4000/v26. Same original owner-only Site.

The user correctly identified that a large library total did not mean every university had its named labs/faculty, and the home was a navigation hub rather than a place to do the student's next step. This release changes that concrete flow.

## Student flow

School/lab/faculty cards in library discovery have a visible Plus action. One click uses POST/workspace/skills/add, starts or resumes a real deterministic Japan guidance plan at the exact selected reference revision, selects that plan and opens the existing main workspace. No pre-add intake form or ZIP import is required. Directory indexes remain source indexes, not executable Skills. Existing comparison, source details and save-only bookmarks retain their separate meaning.

The home now has a private Skill/task rail and embeds the existing real GuidePlan current-step form, submissions, feedback and progress. It reuses the existing tested StepWork and state machine instead of implementing another visual mock. Initial lack of personal conditions is collected by the actual first step. Advanced tools and teacher lessons remain accessible. The duplicate free-Skill panel is removed from discovery; free portable Skill remains under its existing dedicated tab. University cards link directly to the same school's labs and faculty and label counts as collected entries. A missing entry is explicitly not a claim the institution lacks that resource.

GET/workspace is one bounded owner-scoped SQL projection, up to50nontrial/nonarchived tasks, with exact selected-task priority even outside the first50recent tasks. It does not call the old N+1guidance/today or guidance/list endpoints. The workspace is keyed by owner/space. Actual detail is fetched only for the selected plan. No new database schema or new record kind.

POST/workspace/skills/add has strict kind/id/revision input, required original outer operation and original source validation. It reuses an existing nondeleted/nonarchived matching plan without discarding progress. Concurrent distinct outer operations share a stable target/lifecycle inner operation. Archived/deleted plans start a new visible lifecycle; archived works are never unarchived/overwritten. The stable identity includes the previous lifecycle so an old deleted receipt cannot permanently trap re-add. Source snapshot creation is stable within this add flow too: optional internal material IDs and exact owner/refKey collision checks reuse one material/parser job under concurrency. Other material callers retain their original random identity. Original Japan source/method/personal-default/rights rules remain; no paid model-generation job is started. One ordinary material.parse job belongs to the actual frozen reference, not a model call.

The client uses existing useShelfWrite with only the exact new route added to its recovery allowlist. Fast repeated clicks dispatch once; original key/path/body/source revision remains in account/space storage for explicit uncertain-result recovery. Opening/resuming is confirmed only after a server receipt. Task selection is stored per owner/space, not globally. Source revisions and existing student work never silently migrate.

## Real missing academic sources

The spoken school name “信息大学” is ambiguous; we did not assume it meant新潟大学. Actual base records already contain63Niigata lab/directory records plus prior supplements. Two actual information universities had no lab/faculty coverage and were independently checked this turn:

- 東京情報大学, existing ID F112310102538:9namedlabs and45faculty from its総合情報学部総合情報学科 roster, with45official individual profiles.
- 北海道情報大学, existing ID F101310100267:26graduate-directory faculty,19linked individual pages and7directory-only entries;2explicitly named labs. The lab denominator remains unknown for the two partial scopes. Generic research-project entries were not fabricated into named labs.

New fixed release jp-information-rosters-20261118-v1 adds11labs+71faculty in5exact scopes. All prior IDs, bytes, revisions and source histories are retained. It has an independent atomic receipt and checks school readiness, concurrent imports and same-school existing identities. Repeated reads do not duplicate it. Original base rollback knows this release ID. Faculty are platform-curated preparation facts, not methods authored/endorsed by those professors. School counts include actual faculty; list enrichment remains bounded, including third-supplement guards and faculty summary, at most8database calls in the complete fixture.

Primary sources independently opened by root:
https://www.tuis.ac.jp/department/teacher/gakubu_informatics/
https://www.do-johodai.ac.jp/laboratory/
https://www.do-johodai.ac.jp/laboratory/tsuyoshi_mukohara/
https://www.do-johodai.ac.jp/teachers/tsubasayumura/
The last official profile explicitly links https://www.yumulab.org/ . Exact source names and roles retained, including the university's own“ゲーム・loT研究室”spelling. Future2027pages were not counted as current directories. Coverage is not national completeness, institutional endorsement or evidence of teaching efficacy.

## Validation and limits

New b60actual API checks concurrent distinct keys, exact replays, original source snapshot, actual first-step submission/advance, re-add after progress/archive/delete, selected task beyond50, strict selected IDs and owner/sample isolation. UI harness covers rapid Plus, original-operation recovery and real GuidePlan embed contract. Actual React SSR72states covers24languages. New source tests assert every7266original revision unchanged, exact82additions and same-school finders. All16new messages cover24languages with placeholders, and existing locale wording reused where the Chinese key already existed.

Retained57regression suites plus4new suites run, with final results and native/live checks recorded in parent WORKLOG. Updated legacy catalogue totals include82real additions and5scopes; all original-byte/atomicity/source/history assertions stay. Source comparison excludes all known fixed supplement IDs rather than mistaking new legitimate rows for modified old ones. A fixture's NULLlast_op was corrected to its required synthetic marker. Real material.parse work is counted separately; no AI/model job was hidden. VM comparisons normalize object prototypes across separate contexts. Traditional Chinese can correctly share“我的Skill”; message presence/placeholder checks still ensure a real dictionary entry.

No audience expansion, auth bypass, tunnel, relay, local preview forwarding, secret/price/budget change, model purchase, outgoing contact or test-data injection into production. Real browser review after publication is recorded separately; simulated student work does not prove outcomes or every accessibility/device state. Historical b43orders.csv remains missing and uncounted.
