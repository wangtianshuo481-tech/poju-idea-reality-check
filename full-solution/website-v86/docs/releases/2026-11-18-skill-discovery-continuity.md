# Skill discovery, saved references and workbench entry

This batch addresses one continuous student journey: find an institution, browse its laboratories/directories/faculty, inspect or save a fixed reference, then add it to the workbench or resume existing work.

## Observed problems

- A university card could select a university absent from the faculty selector. The selector appeared to show all universities while the actual request still filtered a zero-result institution.
- Entering a university's laboratories and then changing to faculty silently lost the university filter. Result tabs also discarded the typed query.
- Returning to discovery after opening another section discarded the query, filters and confirmed page.
- Empty states suggested actions without providing controls to perform them, and university homepages were labelled as official rosters.
- Saved references had no equivalent to discovery's direct workbench addition. The old preparation entry also dropped a selected school/laboratory revision and could silently select the latest revision instead.
- A faculty profile's verified related laboratory lacked the same direct in-product entry.

## Resulting behavior

One visible university scope applies across result types. It can be cleared explicitly; university names recognized from a query remain a separate explanation of that query and do not become a hidden filter. Switching result types preserves the query and resets pagination. Zero-result searches can still expose the current active university's trusted identity and official homepage, with controls for clearing the query, viewing the same university's directories or widening the search.

Discovery state is retained only in the current browser-tab session, separated by account, real/demo space and product. Draft search text and the submitted query are separate, so paging does not submit unfinished input. Restoration performs no POST or model call and stores no result bodies or credentials.

Saved references reuse the existing idempotent workbench-add operation with their exact kind, ID and revision. Existing reference tasks resume the original workbench thread. Teaching versions and received shares keep their existing entry behavior. Related laboratories are offered only after checking returned ID, active state, laboratory type, matching school and a positive revision.

Actual reference imports mark older revisions as `superseded`. The real import-to-saved-to-start integration exposed another mismatch: the shelf advertised that old revision as available, but preview and workbench addition rejected it. An explicitly selected superseded revision is now accepted only while the same current entity is active. Retired entities, explicit alias revisions and missing revisions remain rejected. Source checks are carried into snapshot creation, plan creation and workbench receipt commits so a concurrent retirement cannot create a new task. No historical reference is silently upgraded.

Changing to a different university clears stale region and ownership filters. The official-homepage action uses the matching current server response, never an untrusted cached URL.

## Reference patterns

Google's official search help describes choosing result types while narrowing the search, with explicit controls for removing filters: https://support.google.com/websearch/answer/142143 . J-GLOBAL's official detail-screen help describes linked institution information and related search from researcher profiles: https://jglobal.jst.go.jp/help/view/detail . Those interaction patterns inform this implementation; no proprietary source code or backend data was copied.

## Scope and limits

Existing catalogue records and original names, hashes and revisions are preserved. This batch does not generate replacement Skills, claim nationwide laboratory/faculty completeness, alter Site sharing, migrate credentials, choose spending limits or establish real model performance. The cloud AI connection remains a separate unresolved configuration requirement.

## Validation

New isolated checks: search context 58; Finder and actual start-form events 39; session-state restoration and identity separation 75; saved-reference and related-laboratory entry 89; actual import/revision/snapshot/retirement integration 47; new 24-language text coverage 857. Existing checks include full-catalogue pagination 449, multilingual institution search 2,809, catalogue pager 8, catalogue rendering 1,239 across 72 renders, saved UI 32 and 24-language saved rendering 243, workspace 31, access policy 833, internationalization 249 and application-tutor integration 89. Counts are assertions in isolated fixtures, not real students or real model responses.
