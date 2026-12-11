# Public source reuse and multilingual university discovery

2026-11-18. Existing private owner-review Site; no new Site or audience change.

## Delivered code

- Real MIT assistant-ui ThreadList source adapted into the authenticated workbench task rail (pinned provenance in docs/vendor/assistant-ui-workspace.md, license in licenses/assistant-ui-MIT.txt). Real task IDs/titles/current action remain. Secondary plan/source/method tools and long plan metadata use native disclosures; current step, forms, validation and truthful unavailable-AI status remain visible. This is a bounded component adaptation, not a full assistant-ui runtime/backend clone.
- Search-only alias index retains all825 Japanese institution identities and matches802 official NIC-Japan English names and659 Chinese-labelled institutions. Exact institution phrases resolve to stable school codes in school/lab/faculty search while topic/person terms remain. Partial-name aliases supplement ordinary search. Selected school and other filters intersect results. 東大 cannot consume 東大阪大学.
- Search normalization uses source-pinned OpenCC glyph data, only in discovery; original reference data, Japanese display names, IDs, revisions, hashes, authored text and stored indices are unchanged.
- Search field/help/empty states now describe Chinese/Japanese/English university inputs in all24 interface languages. Search aliases are distinct from interface translation and do not imply that all lab/faculty names are translated.

## Actual sources and scope

NIC-Japan policy/pages, per-page SHA256 and Wikidata identity checks are recorded in lib/unified/university-search-data.json. OpenCC source commits and dictionary subsets are recorded in lib/unified/search-glyph-data.json with its original license. Twenty-three current university identities lack an exact official English name match and remain explicit gaps; no unverified merge is inferred. The spoken name 西西大学 is not guessed.

Existing catalogue remains825 schools,5872 labs,665 faculty and105 directories. Aliases repair discovery; they do not add missing professors, imply national completeness, or turn source reference records into professor-authored executable teaching. No AI provider, secrets, prices or student submissions changed.

## Personal cloning capabilities installed separately

Pinned upstream clone-website and screenshot-to-code packages include full original instruction/reference files and MIT licenses. Adapted website-clone adds tested explicit unauthenticated public asset capture and manifest-based HTML/CSS rewriting; its unsupported/broken original browser helpers are excluded and documented. Personal installation is separately verified after reconciliation. Public frontend assets and licensed source do not expose private backend code or databases.

## Verification

- Multilingual discovery:2809 assertions over all825 Japanese/802 English/659 Chinese-labelled identities, isolated SQLite API, partial names, school+topic/person, selected-school intersections, punctuation/wildcards, query limits, stable record fingerprints and pagination. No production writes or real model calls.
- Catalogue read449, access policy833, student workspace API28, workbench UI11, workbench SSR1296/72renders/24languages, catalogue SSR924/72renders/24languages, internationalization249, guide290/35renders and product76 checks passed during integration.
- TypeScript, official production build/package and v29 owner-private publication passed. Live v29 browser verified Chinese 新泻大学 resolves to 新潟大学, English TokyoInformationUniversity and Chinese 东京信息大学 resolve to 東京情報大学, its9 lab rows and45 faculty rows, and faculty pagination21–40/45. No student records were created or submitted.
- Observed desktop1280x575 and mobile390x844 showed the actual form still followed too much repeated guidance. A focused-only follow-up moves the form ahead of expanded explanations and compacts the mobile task rail; this is layout work, not a change to evaluation or teaching content. Final live verification recorded in WORKLOG/NEXT_SESSION.

## Focused application form follow-up

For precisely the built-in Japan preparation step and one exact Chinese/Japanese/English four-field group, entry term, degree and admission category use44px single-line text inputs. Research direction remains a3-row textarea. Existing CR/LF answers remain multiline; generic/custom steps retain their original fields. IDs, original strings, handlers,8000-character limits, validation and submit protocol are preserved. Final guide regression350checks/54renders covers allthree field groups, strict predicate exclusions and multiline preservation; TypeScript/diff checks pass. This does not add AI scoring or change server behavior.
