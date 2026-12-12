# Why not just use GPT? — a blind test that defaults to blocking you

AI-assisted skill pack (D25+J70 module). Someone asks "isn't this one prompt to a
general AI?" and all you have is a feature list. This runs the honest version of
the answer: same held-out tasks, criteria and win rule fixed **before** you see
outputs, an independent reviewer voting blind, and a script that refuses to let
you claim a win when the setup was unfair.

It calls no model, judges no quality, and supplies no default threshold — you
choose `min_tasks` and `win_margin` in advance, because an invented default
would be a made-up number. Stdlib Python, no network, no dependencies.

**Status, plainly: zero real runs, zero external users.** The example is labelled
SYNTHETIC and ends in "no winner". It proves the script runs, nothing else.
Our own triage also said this is a module inside a bigger tool, not a standalone
repo: general skill-eval tools already exist.

## Run the synthetic demo

```bash
python3 scripts/blind_compare.py prepare examples/synthetic_protocol.json --out-dir blind_run --seed 7
python3 scripts/blind_compare.py score examples/synthetic_protocol.json blind_run/key.json examples/synthetic_votes.json
python3 tests/run_tests.py
```

`--seed 7` is only so this demo reproduces. **Never use a seed in a real run** —
anyone who knows it can unblind the packet.

## Real run

1. Before seeing any output, write `protocol.json` (copy the example's shape):
   one `claim`, `acceptance_criteria`, your `decision_rule`, `comparison_type`
   (`skill_increment` = model/tools/input/budget/retries identical on both sides;
   otherwise `system`, and the verdict only covers the whole setup),
   `forbidden_terms` that would give a side away.
2. Pick tasks not used during development (`heldout: true`), run both sides for
   real, paste the raw outputs in whole. Keep failures and ties.
3. `prepare` → give `blind_packet.md` to an independent reviewer (not you, not
   the same model grading itself); keep `key.json` away from them.
4. `score` with their votes. `tie` and `unable` are valid votes.

`key.json` stores a SHA-256 of the protocol, so criteria, tasks, outputs or the
win rule edited after `prepare` are caught. Verdict is **BLOCKED** — descriptive
counts only — if any of: not preregistered, a task not held out, unequal
conditions claimed as the skill's own increment, a forbidden term in an output,
a dropped or duplicated vote, a winning vote without a reason, a non-independent
reviewer, fewer tasks than your own minimum, or a missing decision rule.

A pass means only "met your preregistered rule on these tasks, this reviewer,
these conditions". It is not a success rate and not evidence anyone will pay.
If the baseline wins, the tool says the bare AI was enough here. Believe it.

Limits of v1: one reviewer; the script cannot verify that outputs are genuine,
that tasks were truly held out, or that the reviewer never saw the key. It
enforces what is written down, not what happened.

## 中文

「为什么不用 GPT」盲测模块（D25+J70）。看输出前写死一句主张、验收标准和自己定的
胜出规则；用没参与开发的新任务真跑两边；`prepare` 出逐题随机 A/B 的盲评包与
带协议哈希的 key（key 不给评审者）；独立评审者投票后 `score`。事后改标准、非
heldout、条件不等却称 Skill 增量、输出含产品名、丢题、自评、缺规则，任一命中
即 BLOCKED，只给描述性计数。工具不调用模型、不评质量、不给默认阈值。

照实状态：**零次真实运行、零外部使用者**，示例为明标 SYNTHETIC 且结果是无胜者；
定位是模块不是独立仓库。照抄命令见上（`--seed` 仅演示复现，真跑禁用）。
