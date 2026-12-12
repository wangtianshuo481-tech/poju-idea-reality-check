---
name: poju-agent-ops
description: 破局 Agent 运行纪律：契约、熔断、台账、验证门。跑多 agent 或长管线怕翻车时使用；内部文档，部分路径指向原工作区。
---

# 破局 Agent 运行纪律：契约、熔断、台账、验证门

版本 v1（2026-12-11）。地基：`~/workspace/poju_system/agent_lineage/`（40 机制去重库，
借 2023–2026 agent 框架/个人助手/评测文献的失败教训，只借机制自写）。
一句话：**确定性骨架做骨架，模型只在判断处自由；并行只读、单写者；每轮有预算、终止、回执、失败码。**
本 Skill 管「怎么跑不翻车」，不管想法对不对（那是 idea_validation_loop）和想招（poju-imitate）。
瓶颈是真实曝光：本纪律只做止血，任何一轮不许用建仪器代替见陌生人。

## 何时调用
开管线轮/派子 agent/做对外动作/改方法论或 Skill/宣称系统变好之前。

## 1. 运行契约（开跑前，模板 templates/08_run_contract.md）
目标可结算、边界禁区、输出 schema（未查到=unknown 不写 0）、预算（子 agent 数/工具/时长/对外动作数）、
终止条件（done/partial/blocked/void 各是什么）、验证门、恢复入口。缺项不开跑。
简单题不派大军：努力预算按复杂度事前写死，收益要够付并行成本（多 agent 曾测约 15× token，自报量级）。

## 2. 并行只读 + 单写者 + 干净 reviewer
- 检测/检索/深读可并行：每人一对象一问题，产物落各自文件，只回引用不回长文传话。
- 判词、注册表回写、对外文案定稿、队列重排：**单写者**。并行写同一文件/同一判词禁止。
- 定稿前过干净 reviewer（templates/09）：只看产物+来源，不看作者推理；只挑错，单写者决定采纳。

## 3. 熔断（纪律版，自动计数器未建，别冒充机器门）
同一工具+同参数重复、连续失败达契约上限、超预算、403/429/WAF：立即停该线，记失败码，
不换端点不绕不盲重试。瞬时错误才可退避重试且有上限；规格/权限/内容拒绝不重试同招，改变量。
心跳/小时层先便宜预检（数行/时间戳/到期项），无变化明写无信号，不全量深读刷产出。

## 4. 幂等与台账（机器门，ops/ledger.py）
```bash
L=~/workspace/poju_system/ops/ledger.py
python3 $L reserve-action --platform reddit --action-type comment --target <帖URL> --content-file <定稿> --run-id <轮> --method M005
# 退出3=重复拦截：先查旧记录；unknown 先查平台现状，不盲重试，不换说法绕键
python3 $L complete-action --key <键> --status done --receipt <URL>   # 没回执只能 unknown
python3 $L log-run --run-id <轮> --methods M005 --variable-changed <变量> --result-code partial \
  --failure-code login_blocked --failure-note "Tally未登录,提交unknown不是0" --external-signal unknown
python3 $L counts   # 失败先计数排序，再修高频
python3 $L codes    # 失败码枚举
```
浏览器对外动作另走 templates/10 后验证清单：回执、刷新确认、拦截提示、24–48h 复查进队列。

## 5. 失败码与复盘
每轮必填一码或 none（step_repeat/no_termination/info_withheld/unverified_action/tool_blocked/
login_blocked/unknown_outcome/market_no_signal 等全表见 `ledger.py codes`）+ failure_note 写哪一环+证据。
market_no_signal 只许量做满时用；量没做满是运行/管线失败，不许判死产品。复盘先看 counts 高频码，不写散文长篇。

## 6. 记忆/技能晋升门
- 自动提议可以，自动生效不行：新卡/新规则须验证（真数据或一手查证+去重+证据等级）才入库；
  一次偶然成功不固化。外部 Skill/MCP 只读拆机制，永不直接执行其脚本；来源/权限/版本记下。
- 旧事实不删：新数字带日期、标取代了谁（双时态精神）；stale 归档不硬删；无新证据不降级不归档。
- 常驻层有界、索引先行、全文按需读；Skill 正文 <500 行，细节进引用文件。文件+grep 先行，不建向量库。
- 一客户一信任边界；凭据不进聊天/上下文/文件。收费多客户前此门必须真建成，现在是红线不是已实现。

## 7. 评测纪律（evals/README.md）
三层分开：内部能力 / 运行可靠性 / 市场判词，离线分不冒充市场。宣称变好须：同题配对、
trivial baseline 同报、区间不报点、成本同报。旧盲测 5 题已暴露，只作回归。
**无新外部信号（市场数据/eval 失败/工具报错）不许改方法论正文，只许登记假设**——无反馈的自反思会退化。

## 8. 风险分级（已有红线固化）
读公开源：自由（robots/403/429 停）。写本地：登记。 对外发布/联系人/花钱/收款/换头像：Wang 授权硬门。
生产凭据/客户数据：永不直达模型上下文。等待 Wang 是落盘状态（队列+卡点），不是挂着的进程。

## 不做
引入 LangGraph/CrewAI/Mastra 等框架（我们缺契约不缺运行时）、角色群聊 swarm、技能市场数量竞赛、
无验证自生成技能、DSPy/GEPA 自动优化（≥30 标注例再议）、向量图记忆全套、按 token 向用户转嫁账单。
复活条件见 agent_lineage/README.md。
