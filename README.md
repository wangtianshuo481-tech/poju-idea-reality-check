# Poju — idea reality check

**This is not an idea scorer. Bring an idea, a file, or a website; first find the riskiest assumption and the stop line.**

Poju is a personal project. This free package helps you turn what you already have into one question the market can answer, before you spend months building the wrong thing.

Repository: `poju-idea-reality-check` · [中文说明](README.zh-CN.md)

## Quick entry

- **Bring an idea, files, or a website:** https://poju-ai-check.pages.dev/?source=github — free round one, 2026-12-11 to 2026-12-24 (JST), at most 5 free checkups; nothing can be bought yet.
- **70 free self-tests (Chinese):** https://poju-ai-check.pages.dev/tests70/ — AI-generated, not verified with real users, and they do not check external facts; answers stay local.
- **See the work first:** [two real requests, two same-round deliveries](examples/two-real-deliveries.md) — anonymous public-thread cases with the honest denominator; they do not count as customers or payments.
- **Install the Skill:** use the Claude Code commands below, or see the free [Poju Light listing on Agensi](https://www.agensi.io/skills/poju-light). A directory listing is not market validation; submissions without a public page are not listed here as live.
- **Public question:** [Issue #1](https://github.com/wangtianshuo481-tech/poju-idea-reality-check/issues/1) — only numbers you are willing to make public; never private files or credentials.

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

**What one-command install includes:** the Claude plugin contains the main entry, `poju-light`, only. On 2026-12-12, `npx -y skills add wangtianshuo481-tech/poju-idea-reality-check -l` (list only) discovered 2 skills — `poju-light` and `single-question-evidence-check` — not all 220 entries in the Skill index; actual npx installation to disk and the Claude CLI install were not verified on our machine. The remaining 219 index entries under `full-solution/` can be browsed or copied individually; `current-96` and `archived-120` share 95 names, so install only one set.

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

### Start with 15 of the tests (Chinese)

The tests are AI-generated, not verified with real users, and do not check external facts; answers stay local. All 70: https://poju-ai-check.pages.dev/tests70/

- [D22 产品做好了，为什么没人开始试？](https://poju-ai-check.pages.dev/tests70/d22/)
- [D23 有人来问，却为什么没有人付款？](https://poju-ai-check.pages.dev/tests70/d23/)
- [D25 用户问：为什么不用GPT？你能展示什么？](https://poju-ai-check.pages.dev/tests70/d25/)
- [F36 知道该做什么，却总是开始不了？](https://poju-ai-check.pages.dev/tests70/f36/)
- [F42 这条路还值得继续吗？怎样保住已有成果？](https://poju-ai-check.pages.dev/tests70/f42/)
- [A04 投了很多简历，卡点到底在哪里？](https://poju-ai-check.pages.dev/tests70/a04/)
- [A01 这份工作，我该留、谈，还是走？](https://poju-ai-check.pages.dev/tests70/a01/)
- [B13 离开AI提示，你还能做出来吗？](https://poju-ai-check.pages.dev/tests70/b13/)
- [B08 课程看懂了，为什么一做就不会？](https://poju-ai-check.pages.dev/tests70/b08/)
- [C15 研究做了很久，为什么没有可交付进展？](https://poju-ai-check.pages.dev/tests70/c15/)
- [E29 老板说的“做好”，到底指什么？](https://poju-ai-check.pages.dev/tests70/e29/)
- [G46 对方说有兴趣，怎样推进到一次真实合作？](https://poju-ai-check.pages.dev/tests70/g46/)
- [H52 消息发了没回复，下一步怎么判断？](https://poju-ai-check.pages.dev/tests70/h52/)
- [I57 几个方向都想做，现在先推进哪一个？](https://poju-ai-check.pages.dev/tests70/i57/)
- [J68 Skill越装越多，当前到底该调用哪几个？](https://poju-ai-check.pages.dev/tests70/j68/)

### Runnable Skill packs, public questions, and video

- [skills-packs/](skills-packs/) — index of 4 free, offline Skill packs already in this repository. Each pack states its own limits; zero external users so far.
- [Public opt-in Issue #1](https://github.com/wangtianshuo481-tech/poju-idea-reality-check/issues/1) — post one decision you are stuck on, with only numbers you are willing to make public. Do not post private files, credentials, or confidential material. Website entry: https://poju-ai-check.pages.dev/?source=github
- YouTube: [早安 / zaoan](https://www.youtube.com/@zaoanpoju)

## Repository map

- `checklists/` — one-page pre-build checklist
- `templates/` — idea, files, website, and stop-line templates
- `skills/poju-light/` — light AI skill
- `examples/` — self-case and two anonymous public-thread deliveries (not customer cases)
- [diy-prompt/](diy-prompt/) — copy the full DIY prompt, then see the same question checked against public APIs
- [skills-packs/](skills-packs/) — index of 4 free, offline Skill packs (each pack states its own limits; zero external users so far)
- [plugins/poju/](plugins/poju/) — Claude Code plugin (marketplace manifest in `.claude-plugin/`)
- [full-solution/](full-solution/) — public full solution; see its README for what is included, its limits, and what was excluded
- `calibration/` — public ledger format, sample size 0
- `datasets/` — 51 cold-start cases with prerequisites, evidence grades, and sources
- [SKILLS_INDEX.md](SKILLS_INDEX.md) — full free Skill index (220 entries: main entry + current 96 + archived 120 + internal 3; except the main entry, not individually verified)
- [tests70/](tests70/) — 70 free self-tests (static source; answers not uploaded; playable in Chinese at https://poju-ai-check.pages.dev/tests70/ — AI-generated, unverified, does not check external facts)
- [skills/single-question-evidence-check/](skills/single-question-evidence-check/) — offline single-question evidence checker (zero external users so far)

## License and brand

The files in this repository are under the [MIT License](LICENSE). MIT covers only this repository and does not grant rights to the “破局 / Poju” name or logo; see the [brand notice](BRAND.md). The full public solution is in `full-solution/`; credentials and private material are not in this repository.
