# Poju — idea reality check

**This is not an idea scorer. Bring an idea, a file, or a website; first find the riskiest assumption and the stop line.**

Poju is a personal project. This free package helps you turn what you already have into one question the market can answer, before you spend months building the wrong thing.

Repository: `poju-idea-reality-check` · [中文说明](README.zh-CN.md)

## Install in Claude Code

This repository is also a Claude Code plugin marketplace. In your shell:

```bash
claude plugin marketplace add wangtianshuo481-tech/poju-idea-reality-check
claude plugin install poju@poju-idea-reality-check
```

Then start Claude Code and run:

```text
/poju:poju-light
```

Bring an idea, files, or a website. The skill organizes facts versus guesses, names the riskiest assumption, and drafts one real-world test with pass, change, and stop lines. It does not score ideas, do complete market research, or execute the test for you.

To try a local checkout for one session without installing:

```bash
claude --plugin-dir ./plugins/poju
```

Or use the standalone skill without the plugin: copy `skills/poju-light/` into `~/.claude/skills/`.

## Start with what you have

You do not need to squeeze everything into one sentence.

- **An idea:** one sentence or a short note is enough.
- **Files:** a plan, research pack, prototype notes, spreadsheet, or existing project archive.
- **A website or product:** something already built, even if nobody is using it yet.

## What this free package does

1. Organizes the material you already have.
2. Separates facts, guesses, and missing evidence.
3. Lists the strongest reasons the idea may fail.
4. Names the single riskiest assumption.
5. Drafts one real-world test with a cost limit, a pass line, and a stop line.

The free package helps you ask the right question. It does not pretend that an AI opinion is market evidence.

## Use it

1. Read the [one-page checklist](checklists/before-you-build.md).
2. Copy the template that matches your material:
   - [Idea](templates/idea.md)
   - [Files or project archive](templates/files.md)
   - [Website or existing product](templates/website.md)
3. Fill in the [riskiest assumption and stop line](templates/riskiest-assumption-and-stop-line.md).
4. If you use an AI assistant, give it the [light skill](skills/poju-light/SKILL.md) and your completed template.

## DIY prompt: corner your idea, then check it for real

[Copy our full prompt, then see the same question checked against public APIs](diy-prompt/README.md) — real links, dated numbers, and what was not checked. 0 customers, 0 payments; the example is our own product.

## Free dataset: 51 cold-start cases

[51 cold-start cases, sorted by what they required first](datasets/51-cold-start-cases.md) — audience, budget, existing stock, an expired window, or conditions a zero-audience builder could actually test. Failure and warning cases stay in, every number keeps its source and evidence grade, and a [CSV](datasets/51-cold-start-cases.csv) is included. The dataset is in Chinese.

## Poju judges itself

The [case about Poju itself](examples/poju-itself-draft.md) shows the method and what remains unproven. It is not a customer case.

[Two real requests, two same-round deliveries](examples/two-real-deliveries.md) — anonymous public-thread cases from 2026-12-12, honest denominator included ([中文](examples/two-real-deliveries.zh-CN.md)).

## Honest status

> Status as of 2026-12-11: 0 customers, 0 payments, 0 public calibration cases. We publish the method, our self-verdict, and the empty ledger first; verdicts entered there are locked before testing, and misses stay.

See the empty [public ledger](calibration/README.md): sample size 0, no accuracy claim. Cases enter it only with the material owner's permission, and the number of cases without public permission is disclosed without private details. No invented customers, testimonials, revenue, or success stories; likes, stars, and polite interest do not count as market validation.

## Where the free package stops

Poju Light does **not** do complete market research, recruit people, run ads, conduct interviews, execute a test, or review real results for you. It also does not guarantee that an idea will work.

Free round one runs 2026-12-11 to 2026-12-24 (JST): at most 5 free checkups, 0 customers, 0 payments, and nothing can be bought yet. Bring an idea, files, or a website here: https://poju-ai-check.pages.dev/?source=github

Do not post private files or credentials in a public issue; see [CONTRIBUTING.md](CONTRIBUTING.md).

## 70 free self-tests and the full Skill index

- [Play the 70 free self-tests (Chinese)](https://poju-ai-check.pages.dev/tests70/) — 70 free static self-tests across 10 directions, AI-generated and not verified with real users; self-tests do not check external facts, and results come only from your own choices. Static source: [tests70/](tests70/) (answers stay local and are not uploaded).
- [SKILLS_INDEX.md](SKILLS_INDEX.md) — full free Skill index (220 entries: main entry + current 96 + archived 120 + internal 3; except the main entry, not individually verified).
- [skills/single-question-evidence-check/](skills/single-question-evidence-check/) — a small offline checker for one specific claim (Python standard library only; it does not browse or invent numbers; zero external users so far).

## Repository map

- `checklists/` — one-page pre-build checklist
- `templates/` — idea, files, website, and stop-line templates
- `skills/poju-light/` — light AI skill
- `examples/` — self-case
- `calibration/` — public ledger format, sample size 0
- `datasets/` — 51 cold-start cases with prerequisites, evidence grades, and sources
- [SKILLS_INDEX.md](SKILLS_INDEX.md) — full free Skill index (220 entries: main entry + current 96 + archived 120 + internal 3; except the main entry, not individually verified)
- [tests70/](tests70/) — 70 free self-tests (static source; answers not uploaded; playable in Chinese at https://poju-ai-check.pages.dev/tests70/ — AI-generated, unverified, does not check external facts)
- [skills/single-question-evidence-check/](skills/single-question-evidence-check/) — offline single-question evidence checker (zero external users so far)

## License and brand

The files in this repository are under the [MIT License](LICENSE). MIT covers only this repository and does not grant rights to the “破局 / Poju” name or logo; see the [brand notice](BRAND.md). The full public solution is in `full-solution/`; credentials and private material are not in this repository.
