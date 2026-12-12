---
name: single-question-evidence-check
description: Check whether one specific claim or small decision has external evidence behind it — research primary and counter-evidence first, then let a script mechanically render the verdict template and delivery checklist. Anything not found is written as unknown; market numbers are never invented.
---

# Single-Question Evidence Check

English version of `SKILL.md`. If your skill loader only reads `SKILL.md`, copy this file over it or point the loader here; the script and examples are shared. The script prints Chinese by default; pass `--lang en` for English labels, checklist, warnings, and verdict words. Language changes wording only, never the verdict rules, and text supplied in the input is not translated.

## When to use it

The user has one specific claim to check (for example, "a homepage of about 250 words is a threshold with external evidence behind it"), or one small decision about what to test first. This is not a whole-market report. One question at a time.

## Steps

1. Compress the question into one falsifiable `claim`. Record any numbers the user reported exactly as reported in `user_numbers`, labelled self-reported; if they gave none, leave it empty.
2. The operator researches external evidence: primary sources first (official or original data), and a deliberate search for counter-evidence is mandatory. For each entry record `source`, `finding`, `stance` (`supports` / `refutes` / `unknown`), `tier` (`primary` / `secondary` / `anecdote`), `limitation`, and `url`. Quantities that cannot be found (search volume, true sales, conversion rates) are written as `unknown` — never estimated, and ratings are never treated as sales.
3. Save the JSON (format in `README.md`; real anonymised inputs in `examples/`, including the English `case2_anonymous.en.json`) and run:
   `python3 scripts/evidence_check.py <input.json> --lang en`
4. The script does only mechanical work: validation, counting, conflict and missing-field flags, the verdict template, and the checklist. No usable evidence always renders "insufficient evidence"; supporting and refuting entries together always render "evidence conflict", and the operator must then judge entry by entry which side to believe and say why — the script does not adjudicate. One-sided evidence with an `unknown` entry present renders only "leans for/against, not settled"; unknown key quantities must never be presented as a settled verdict. Tiers are shown but do not weight the verdict, so check the evidence quality yourself.
5. The operator adds a one-variable next test and a stop line, based on the user's real situation. Deliver only when the checklist passes (the last two items are always rendered unticked and counter-evidence is ticked only when a refuting entry exists, so verify and tick those manually — see `README.md`); do not deliver with missing URLs or limitations, and if no refuting entry was found, say what was searched.

## Red lines

Do not invent numbers. Do not treat self-reported figures as verified. Do not hide sample limitations in an appendix — keep each limitation next to its finding. Do not use this template to pretend a market was researched. This pack does not go online; the quality of the result is exactly the quality of what the operator actually looked up.

## Grounding, stated plainly

The two examples (case2 also in English translation, same facts and numbers) are anonymised replays of operator-run deliveries from 2026-12-12 (no author names, product names, post links, or private information; URLs left blank, so the examples carry missing-URL warnings and are not delivery-ready). This packaged skill has had zero external users, and no effectiveness, customer, or revenue outcome is claimed for it.
