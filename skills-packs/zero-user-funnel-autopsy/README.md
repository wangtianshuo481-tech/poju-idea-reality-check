# 零用户尸检 / Zero-User Funnel Autopsy

AI 制作说明：本包由 AI（Muse）在人指挥下制作。零外部使用者，未验证能带来用户、采纳或收入；合成示例已标明合成，自家示例为真数。

产品上线后某一环是 0 时，机械定位卡在哪一环。脚本不联网、没有行业基准、不编数字：unknown 保持 unknown，非零数字算不算好它不判。

## 照抄命令（包根目录，Python 3 标准库，无安装）

```bash
python3 scripts/funnel_autopsy.py examples/synthetic_zero_signup.json
python3 scripts/funnel_autopsy.py examples/self_free_round.json
python3 tests/run_tests.py
```

自己的输入把路径换成自己的 JSON。输出到 stdout，不写文件（测试会重写 `examples/*_output.md`）。

## 输入

| 字段 | 必填 | 说明 |
|---|---|---|
| `product` / `window` | 是 | 产品；数字的测量时段/队列 |
| `stages` | 是，≥2 环 | `[{"name":"访问","count":120},...]`，同一队列子集漏斗、顺序即漏斗顺序；没量过 `count: null` |
| `channels_tried` | 否 | 字符串数组；`[]`=自报未分发，缺省/null=unknown |
| `price_asked` | 否 | `true/false/null`，自报 |
| `next_test` / `stop_line` | 否 | 执行者填，脚本不代填 |

前提：各环同一时段/同一队列、后环是前环子集。不满足就别用——下游大于上游时脚本判「数据不一致，未定位」，不会替你圆。

## 定位规则（仅由已供数字）

| 情况 | 输出 |
|---|---|
| 下游已知数 > 上游已知数 | 数据不一致，未定位 |
| 第一环 = 0 | 卡在第一环，后面无从判断 |
| 某环 = 0 且上环 > 0 | 卡在这一环；内部原因脚本分不出来，须查外部证据 |
| 某环 = 0 但上环 unknown | 未定判，先量上游 |
| 无 0 但有 unknown | 证据不足 |
| 全 > 0 | 不是零形态；无基准，不判好坏 |

转化百分比仅相邻已知数的算术，不带基准判断。退出码：0 已渲染（含证据不足/不一致）、1 输入不合格、2 用法错误或 JSON 读不了。

## 已知缺口
零次真交付验证、零外部使用者；只有中文；脚本验不了数字真假、是否真查过反面证据；LICENSE 见本包 `LICENSE`（与仓根 MIT 同文）。技能步骤见 `SKILL.md`。
