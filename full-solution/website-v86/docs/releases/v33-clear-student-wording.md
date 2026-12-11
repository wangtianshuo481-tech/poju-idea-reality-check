# Clear student-facing wording

2026-11-18. User feedback: “Where are you stuck?” assumes difficulty; “Degree” does not explain whether it means a current qualification or the course being applied for. This release clarifies the student flow rather than changing its data model.

## What students see

- Guidance asks what the user hopes to achieve and what help they want. The task-local tutor prompt follows the same goal-first principle without presuming a deficit. Existing task/source/independent-practice/usage/budget restrictions remain; no AI connection is added.
- The shared application selectors ask when the user wants to begin studying, which degree or course they want to apply for, which research field interests them, and which application route they intend to use. Visible help explicitly separates intended degree from current qualifications and entry time from application time.
- Creation, workbench and target editing use the same labels and help. Feedback labels identify the application course/time/route. Undecided is displayed as “还没确定”; stored undecided values remain unchanged.
- Submission, preparation, help and status wording is neutral and concrete. Known, exact built-in intake instruction/criterion/help boilerplate has a display-only equivalent. Arbitrary teacher instructions, source quotations, original answers, historical record contents and stored field keys are retained.
- Fifty-two shared UI strings are localized across24 interface languages through existing locale bundles. No new dependency, schema, catalogue reconstruction, access change or real model call is required.

## Verification

Relevant existing choice/guide/tutor/feedback tests retain their behavior assertions while using the new labels. New goal-only input checks retain the original question payload and independent/unavailable/unconfirmed-usage gates. Exact boilerplate matching must not rewrite arbitrary authored instructions. Translation coverage includes every new key in all24languages, placeholder parity and lazy bundle completeness. TypeScript, production build/package and live field/goal rendering are verified before handoff. No student records are created or submitted during live UI review.
