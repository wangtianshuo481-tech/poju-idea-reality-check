# Single-Question Evidence Check

A small, offline checker for one specific claim or one small decision. A human or AI operator first researches the question, including evidence against the claim. The script then does only the mechanical work: it validates the supplied JSON, counts the evidence that was actually supplied, flags missing fields and conflicts, and renders a verdict template with a pre-delivery checklist.

Chinese skill instructions are in [`SKILL.md`](SKILL.md); the English version is in [`SKILL.en.md`](SKILL.en.md).

## What this is not

- It does **not** browse the web, call an API, or research a market for you. The script uses only the Python standard library and fetches nothing.
- It does **not** invent or estimate market numbers. Quantities the operator could not find — search volume, true sales, conversion rates — must be recorded as `unknown`.
- It does **not** judge evidence quality. The verdict word is derived mechanically from the `stance` values supplied; evidence tiers (`primary` / `secondary` / `anecdote`) are counted and shown, but they do not weight the verdict. One anecdote with no refuting or unknown entry will still render as "current evidence supports", with the checklist showing that no primary evidence was supplied. Read the checklist and warnings, not just the verdict word.
- It is not a delivery gate. Warnings (missing URL, missing limitation) do not change the exit code; the operator must clear them before delivering.
- This packaged skill has had **zero external users**. Nothing here claims that the pack improves decisions, saves time, or produces any customer, adoption, or revenue outcome.

## Requirements and usage

Python 3, standard library only. No installation, no network. Run these from the pack root (the directory containing this README); the relative paths do not work from elsewhere. The checker prints to stdout and writes no file — add `> out.md` if you want one.

```bash
python3 scripts/evidence_check.py examples/case1_anonymous.json
python3 scripts/evidence_check.py examples/case2_anonymous.en.json --lang en
python3 tests/run_tests.py
```

For your own input, replace the example path with your JSON file's path.

Note: running the tests regenerates the test fixtures and the example output files (`examples/case1_output.md`, `examples/case2_output.md`, `examples/case2_output.en.md`).

**Output language:** Chinese by default. `--lang en` prints English labels, checklist, warnings, errors, and verdict words, following the verdict table below. Language changes wording only, never the verdict rules; text supplied in the input is not translated.

## Input format

A JSON object. See `examples/case1_anonymous.json` and `examples/case2_anonymous.json` for real (anonymised, Chinese) inputs, and `examples/case2_anonymous.en.json` for an English translation of case2 (same facts and numbers, no new figures or URLs).

| Field | Required | Meaning |
|---|---|---|
| `question` | yes | The one question being checked |
| `claim` | yes | The specific, falsifiable statement under test |
| `evidence` | yes (may be `[]`) | Evidence the operator actually found |
| `user_numbers` | no | Numbers the user reported, recorded as reported; if absent, the output says unknown rather than estimating |
| `next_test` | no | One-variable next test, written by the operator |
| `stop_line` | no | Stop line, written by the operator; the script never fills this in |

Each evidence entry:

| Field | Required to count | Meaning |
|---|---|---|
| `source` | yes | Where the finding came from |
| `finding` | yes | What the source actually shows |
| `stance` | yes | `supports`, `refutes`, or `unknown` |
| `tier` | yes | `primary`, `secondary`, or `anecdote` |
| `limitation` | no (warned if missing) | Sample or method limitation, kept next to the finding |
| `url` | no (warned if missing) | Link a reader can re-check |

Entries missing a required field, or with an invalid `stance`/`tier`, are excluded from the verdict and listed as warnings. A non-object top level or evidence entry is invalid input instead (exit `1`, nothing rendered).

## Verdict rules

Derived only from the stances of usable evidence:

| Supplied evidence | Script output (Chinese) | Meaning |
|---|---|---|
| No supporting and no refuting entry (empty, unknown-only, or all entries unusable) | `证据不足` | Insufficient evidence — never a guess |
| Supporting and refuting entries both present | `证据冲突（须人工/AI 逐条判定信哪边，脚本不裁定）` | Evidence conflict — the operator must say which side they believe and why; the script does not adjudicate |
| One-sided, but an `unknown` entry is present | `现有证据倾向支持，但有 unknown 条目，未定判` / `现有证据倾向不支持，但有 unknown 条目，未定判` | Current evidence leans supporting / leans against, but unknown entries remain — **not settled** |
| One-sided, no unknown entry | `现有证据支持` / `现有证据不支持` | Current evidence supports / does not support |

The "not settled" downgrade exists because a real case exposed the failure: supporting entries plus explicitly unknown demand and sales figures originally rendered as a settled verdict. Unknown key quantities now keep the verdict open.

Exit codes: `0` rendered (including insufficient evidence and warnings), `1` invalid input (for example an empty `claim`, or `evidence` not a list), `2` usage error or unreadable/invalid JSON.

Checklist ticks are only partly mechanical: the script ticks primary evidence, limitations, and URLs from the input, and counter-evidence only when a refuting entry is present (searched-but-none-found must be stated and ticked by the operator). The last two items — unknowns written as `unknown`, and the one-variable next test plus stop line — are always rendered unticked, even when `next_test`/`stop_line` are supplied; the operator verifies and ticks them manually before delivering.

## Examples and their limits

The two examples are anonymised replays of operator-run deliveries from 2026-12-12 — no author names, product names, post links, credentials, or private information. They are not usage of this pack by anyone else, and they do not prove the pack works for other people.

- `case1` — one primary refuting entry, no unknown entry: verdict "current evidence does not support".
- `case2` (also in English: `case2_anonymous.en.json` / `case2_output.en.md`, a translation of the same anonymised facts — same numbers, `unknown` entries, and blank URLs, nothing added) — two supporting entries, no refuting entry, and search volume, category listing count, and true per-item sales all `unknown` (ratings were not treated as sales): verdict "leans supporting, but unknown entries remain — not settled". The counter-evidence checklist item stays unchecked, and no quantitative stop line was set in the original delivery, so none was backfilled.

URLs are deliberately left blank in the anonymised examples, so all outputs carry missing-URL warnings and the examples are **not** delivery-ready or independently reproducible from this pack alone. Self-reported figures in `case2` are labelled as self-reported and not independently verified.

## Tests

`python3 tests/run_tests.py` — 13/13 passing locally on 2026-12-12 (Python 3.12.3): both anonymised real cases, zero evidence does not guess, conflict is not adjudicated, empty claim rejected, incomplete evidence excluded, broken JSON rejected, unknown-only does not guess, default Chinese output byte-for-byte unchanged (pre-`--lang` hashes), English leans-but-not-settled, English zero evidence does not guess, and the English case2 example (leans supporting but not settled, unknowns kept, three missing-URL warnings), and a non-object top level rejected cleanly without a traceback.

## Known gaps

- `case1` is Chinese only; `case2` has an English translation. `--lang en` localises the script's own wording but does not translate supplied text.
- No evidence-quality weighting, no source verification, and no check that the operator really searched for counter-evidence — the checklist only shows whether a refuting entry was supplied.
- Zero external users, so usability by anyone other than the operator is untested.
