# v24 — Official academic roster completion

Entry: Skill 库 → 全国目录覆盖 → 补全官方名录 (`#/library/rosters`). Student reference discovery, own work, creator drafts and fixed published Skills keep their existing routes and records.

## Result

This release adds an operator workflow for a bounded official list: load a checked list or upload/paste CSV/TSV, choose the school and exact published scope, inspect duplicates and gaps, explicitly link identities or defer rows, preview, attest the exact source, and commit. Import history can be loaded, exported and withdrawn. The current database coverage includes committed manual scopes. Unknown scope totals remain unknown; omitted entries do not delete existing records or create a university-wide completeness claim.

The bundled `jp-rosters-20261118-v2` supplement contains 266 independently named faculty records in seven exact scopes. The original 7,266 reference revisions, the preceding 501-lab/241-faculty supplement and the separate 87 detailed faculty profiles retain their content, IDs, hashes and history. With the unmodified bundled baseline present, isolated integration checks observe 825 university records, 5,861 lab references, 594 faculty references, 105 research directories and 53 checked list scopes. These are reference/preparation assets, not 594 professor-authored executable teaching methods or proof of graduate supervision eligibility.

| School | Exact source scope | Observed list rows |
| --- | --- | ---: |
| 新潟大学 | 農学部教員 | 58 |
| 新潟大学 | Agriculture page: Sado-center program faculty | 7 |
| 新潟大学 | Agriculture page: Science/Field Science program faculty | 10 |
| 新潟大学 | Chemistry program faculty, excluding administrative staff | 12 |
| 東京大学 | Information Science and Technology primary appointments, source dated 2026/4/1 | 105 |
| 京都大学 | Intelligence Science and Technology course, retaining listed special/linked appointments | 41 |
| 神戸大学 | Mechanical Engineering published faculty list, retaining listed assistant/guest titles | 33 |

Names, original roles, sub-units and published profile URLs are factual source metadata. No biographies, emails, phone numbers or teaching-method descriptions are copied. Retrieval/check date is 2026-11-18; it does not substitute for the publisher's own update date. The Niigata Agriculture page's separate fellow/special-faculty section and Chemistry office staff are outside the selected denominators. No list proves current admission rules, student acceptance, endorsement, authorship or permission to reuse a faculty member's method.

## Primary sources and benchmark decisions

- Niigata Agriculture: https://www.agr.niigata-u.ac.jp/teachers — separate the three clearly labelled faculty sections; do not collapse them into a whole-university denominator.
- Niigata Chemistry: https://chem.sc.niigata-u.ac.jp/staff.html — use the faculty section and retain exact roster roles.
- Tokyo IST: https://www.i.u-tokyo.ac.jp/edu/stud/teach.shtml — respect the published primary-appointment scope and 2026/4/1 date.
- Kyoto IST course: https://www.i.kyoto-u.ac.jp/course/ist/ — preserve special and linked appointments as listed. Web retrieval returned403; direct official HTML was obtained successfully for enumeration.
- Kobe Mechanical: https://www.eng.kobe-u.ac.jp/organization/staff/mechanical.html — retain listed assistant/guest roles and do not invent missing individual profile links.
- Niigata university research index: https://www.niigata-u.ac.jp/contribution/research/information/ — official directory entry is the starting point, individual research/admission evidence remains a separate check.
- researchmap application: https://researchmap.jp/public/other-document/application and official API terms https://researchmap.jp/outline/notice/Terms_of_Service_for_the_researchmap_Web_API_Jpn.pdf — API use requires the provider's application process. This release makes no such API call, assumes no key and does not claim a national researcher denominator.
- J-GLOBAL help: https://jglobal.jst.go.jp/help/view/detail — corroboration by researcher profile is distinct from a university list's declared scope; linked services do not become independent coverage totals.
- ORCID import guidance: https://support.orcid.org/hc/en-us/articles/360006973133-Add-works-to-your-ORCID-record — borrow explicit import entry points, item-level source attribution and trusted-source review. No ORCID integration or automatic external synchronization is claimed.
- D1 official limits: https://developers.cloudflare.com/d1/platform/limits/ — the2MB scalar/row limit requires bounded matching projections. The largest current school's657 historical lab revisions contain2,518,231bytes of source text; the new preview pins identity fields and content hashes instead of concatenating whole biographies. Per-school scope ordinals resolve same-millisecond commits, the overview reads scope summaries and history loads compact metadata. All new saved batch rows are bounded below the scalar limit.

Reproducible extraction used official HTML structures, not search-snippet names. Raw HTML is retained only as scratch research evidence. Raw HTML SHA-256: Tokyo `d400f63bbe7c6c79da82b759bbac205c82493af7642eebac8d743199f478e1e4`; Kyoto `c7697e6e32ca47ec35f578ce163bb8e5677a78451c5ae006e53aebf31dc7d361`; Kobe `2ceefa3dff6ffc5d9b84e5de8c0c70f604be29ec37e1fcbb67d1ea8cd7960ba7`. Source identities and all source links travel with each reference.

## Implementation and invariants

- Operator authorization remains server-side and sample-space import is refused. All six new API routes retain the instance's owner gate. No audience, identity, runtime model, cost limit or secret changes.
- No outbound fetch, model call or job from list curation. CSV/TSV accepts at most300 rows/512,000bytes, uses literal data only, checks supported headers/quotes/limits, and formula-neutralizes exported cells. Sources must be a public HTTP(S) URL on the school's domain or an exact independently checked bundled official list. Public linked profiles are not automatically fetched.
- Names are normalized for matching without changing the source display. Name alone is insufficient for automatic merging. Exact same-name independent-profile matches can link; ambiguous rows require an explicit original ID or deferral. Different same-name identities require distinct independent profile links and a written distinction. Repeated identities cannot inflate availability.
- Read-only preview binds the normalized input, school revision/content, relevant reference snapshot and prior scope. Publication recomputes the preview and uses atomic SQL guards for reference content, scope state and competing catalogue imports. Same-hash data changes are also caught. Added rows, global batch receipt and account operation/audit commit together. Original IDs and all existing reference revisions remain untouched.
- Required operation keys and exact original body/path/hash survive an unknown acknowledgement in the existing account/space-scoped seven-day recovery mechanism. No automatic retry; recovery remains available when current source context is unavailable.
- Each checked manual scope is an append-only batch; the latest active snapshot of that scope drives coverage. Skipped rows stay pending. Withdrawal retires only the batch's own unchanged additions; later revisions and another active checked list's references block it. Existing learner work keeps its exact snapshot. Base catalogue restoration also retires both fixed supplements, retaining all revisions.
- New interface and server messages:83 keys through the actual24-language loader, including Arabic direction and existing authored-language preservation. The module has file upload, explicit language-independent CSV columns, selected-locale labels and no automatic language navigation.

## Verification and limits

New b57 checks exercise real API handlers/D1-shaped atomic batches, the actual UI/mutation hook in an isolated storage/transport harness, React SSR and the selected-locale loader. The API suite includes300-row publication, exact source and scope guards, duplicate and same-name resolution, permissions, repeats/concurrent clicks, replay conflicts, historical-task continuity and withdrawal dependencies. The separately tested existing reference-to-creator-draft flow schedules its one existing `material.parse` job; curation adds none and the tests do not execute paid providers.

Focused results: API68checks (including the largest real bundled school under D1 scalar/row/statement/result limits and same-millisecond scope replacement), UI24checks, SSR363checks/121renders/24languages, locale7,765checks/83keys. The retained access-gate suite reports818checks. Broader regression results and the corrected second-supplement rollback assertion are retained in the work log.

Live signed-in browser, layout, keyboard focus, assistive-technology and physical-device checks remain unverified under this checkout's no-tunnel/no-forwarding contract. SSR is not browser testing. National university/lab/professor completeness, live source accuracy after the check date, real-model guidance quality and actual student outcomes remain unproven. The historical b43 `orders.csv` fixture remains missing and is not counted as passed. Publication metadata and final check counts are recorded in the parent work log after native deployment verification.
