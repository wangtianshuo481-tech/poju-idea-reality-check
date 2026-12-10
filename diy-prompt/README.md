# Before you ask an AI "is my idea any good?", use this prompt to corner yourself

> Our ledger, honestly: **0 customers, 0 payments**. The worked example below is our own
> product, not anyone else's idea. No prices, no promise of success.

"Just ask an AI" is right — halfway. Chat can take your idea apart and force your own
assumptions into the open. What it cannot hand you is today's real market entries.
This page shows both halves: our own prompt in full, then the same question actually
checked against public APIs, so you can verify the gap yourself.

## 1. The prompt (written by us, copy it freely)

```text
You are not here to encourage me. You are here to corner this idea
before I spend money or write code.

My idea (one sentence):
Where I actually am (idea only / a page / launched, with real visitor
and paying-user counts):
What I actually have (time, money, people I can talk to directly,
existing audience; write "none" where it is none):

Answer in this order, no skipping:

1. Restate and narrow. One sentence: what am I selling, to whom?
   If I described two products, split them and say which can be
   tested first.
2. The riskiest assumption. List what must all be true for this to
   work, then pick the one that kills everything if it is false.
   Explain why it is that one, not whether the tech is possible.
3. Counter-evidence first. Look for reasons this fails: who may
   already give it away free, what people muddle through with today,
   why they might not pay. If you find no counter-evidence, say
   "I have not checked" — never write "there are no competitors".
4. Label every key claim as (a) information I gave you,
   (b) your inference, or (c) a fact that needs checking online.
   For (c), if you cannot browse and verify right now, write
   "unverified". Do not invent links, numbers, company names,
   market sizes, or scores.
5. What to check. Give me a checklist: which public places to search
   for people complaining about this problem, which similar products
   to inspect for how they charge, which dead lookalikes to find and
   why they died. For each item, say what result would be good news
   and what would be bad news.
6. One smallest test. Design exactly one round: who (a specific
   place, not "target users"), the single variable changed, what
   number to watch, sample size, deadline, cost cap. Fit it to the
   real resources I listed above; if I have no money, do not push
   ads, borrowing, or going all in.
7. Pass line and stop line, written in advance. Both need concrete
   numbers and dates, plus what happens when the line is hit.
   Too little exposure is a pipeline failure, not proof the product
   is dead; enough exposure and nobody moves means stop.
8. One thing to do today, and what I am not allowed to do this week
   (for example, adding features).

End with a verdict, one of: keep testing / adjust then test /
risk not viable / not enough information, check first.
Do not soften the verdict to please me. Do not give a success
percentage unless you can state the denominator and the data source.
```

## 2. The same question, actually checked (our own product, 2026-12-11)

The question: "a tool/service that helps indie developers validate an idea."
On 2026-12-11 04:45 JST we ran our public-API search script
with the query `idea validation`: 2.0 seconds,
53 candidate entries after de-duplication (2 duplicates dropped). **API hit counts
are broad matches, not competitor counts and not market size**; relevance filtering
is word-level, so entries need a human read before they belong in a report.

Real numbers per source (max 10 kept per source):

| Source | API hits | Fetched | Kept | Note |
|---|---|---|---|---|
| HN Show HN | 37 | 20 | 10 | Phrase query `"idea validation"` |
| HN Ask HN | 67 | 20 | 10 | Real question posts |
| App Store (US) | API gives no total | 20 | 6 | All 6 kept apps free, 0–1 ratings each |
| Hugging Face Spaces | API gives no total | 2 | 2 | 2 demos, 0 likes each |
| GitHub repos | 2,748 (broad match) | 20 | 8 | Includes word noise (e.g. IntelliJ IDEA repos); not a competitor count |
| GitHub skills variant | 6,020 (broad match) | 20 | 2 | Repo search variant; SKILL.md full text needs login |
| Crossref papers | Total suppressed (broad) | 20 | 10 | Title relevance only |
| arXiv | 4 | 4 | 0 | All 4 off-topic, correctly filtered out |
| Patents (Google Patents) | 12 | 12 | 7 | Snippet contains the words ≠ on-topic; needs a human read |
| SSPAI (Chinese articles) | — | 0 | 0 | English query, no Chinese terms: **not checked**, not "checked and empty" |
| Website tech fingerprint | — | 0 | 0 | No URL given this run |

A few entries you can click and verify (points/comments/stars are what the API
returned at query time, not revenue):

- Show HN "I accidentally built a startup idea validation tool" — 2025-08-12,
  15 points / 49 comments. https://news.ycombinator.com/item?id=44881440
- Show HN "EarlyBird – build your landing page for idea validation" — 2022-12-25,
  50 points / 1 comment. https://news.ycombinator.com/item?id=34125869
- Show HN "Upboat, idea validation with a twist" — 2013-06-21, 74 points /
  43 comments. People were launching this on HN in 2013.
  https://news.ycombinator.com/item?id=5916181
- Show HN "I've created a platform to help indie hackers with idea validation" —
  2026-07-04, 2 points / 0 comments. https://news.ycombinator.com/item?id=48781963
- GitHub `MaxKmet/idea-validation-agents` — 534 stars / 58 forks (API response
  2026-12-11, last push 2026-06-16). Stars ≠ revenue.
  https://github.com/MaxKmet/idea-validation-agents
- The 6 kept US App Store lookalikes are all free with 0–1 ratings (e.g. Lumbit,
  released 2026-11-05, 0 ratings).
  https://apps.apple.com/us/app/lumbit-ai-idea-validator/id6826306802?uo=4

This card is not flattering to us, and we are printing it anyway: lookalikes have
launched from 2013 to today, free apps sit unrated, and the automated-verdict layer
is crowded and free. That matches our own evidence pack #0 (0 customers, 0 payments;
nobody has proven they will pay for this).

**What this run did not check:** Reddit / X / Xiaohongshu / V2EX / Jike / Bilibili /
WeChat / Product Hunt search (no public API, 403, or login-walled); SSPAI this run
(English query); how competitors actually charge on their own sites, dead lookalikes
and causes, human-checked complaint posts — that is the manual evidence pack, not
this card. Not found ≠ does not exist.

## 3. What chat alone cannot give you (a checkable list; we fake no AI output)

We show no chat tool's output here, and we invent none. Only gaps you can verify:

1. **Clickable links**: chat without browsing cannot hand you the real entries the
   APIs returned today; if it offers links, click every one — invented links look
   exactly like real ones.
2. **Sourced numbers with dates**: 37 Show HN hits, 534 stars, 0–1 ratings each carry
   a query date and a source; a number in chat with neither is inference, not evidence.
3. **What was not checked**: a real check leaves a gap list ("SSPAI not checked,
   arXiv filtered to 0, GitHub contains noise"); chat rarely reports its own blind
   spots, which is why it reads as more complete.

The prompt gets your question right; the check shows you what the market looks like
today. Do both halves.

---

Want us to do the second half by hand (real complaint posts, how lookalikes charge, dead lookalikes)? The free first round takes a URL or one sentence here: https://tally.so/r/e564Ex?source=diy_github_en
