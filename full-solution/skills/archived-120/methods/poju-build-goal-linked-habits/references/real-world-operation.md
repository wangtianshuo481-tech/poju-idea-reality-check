# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 把回关键邮件等习惯连到真实事件、当前可用稿和有限时间；触发未出现不算漏做。
2. 口语习惯可以连到一个具体排练及反馈，不用连续天数替代任务质量；对错需本人实际回答后观察。
3. 出差/照护改变后优先跳过、暂停或重排必要事项。Reclaim的skip和delete、Finch的暂停操作分别处理，不以提醒维持强迫性打卡。

按需要读取当前个人方法：`poju-coordinate-daily-capacity`、`poju-run-adaptive-practice`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S106-1｜经常忘记回复关键邮件

触发：重复行为确实影响当前项目。
输入：真实收件机会、已有模板、可接受线索。
本轮产物：低负担处理习惯与备用。
可观察结果：重复处理更容易且不以连续天数替代真实效果。

- 确认回复行为服务哪项本人目标；None。
- 区分真正需要回复和不必回复的邮件；None。
- 先备常见短稿减少启动摩擦；None。
- 选真实收件/收工线索并设低容量版本；当天无线索不算漏做；拒收或暂停状态不继续触发。
- 看漏项质量负担和实际用途再调整；None。

### S106-2｜想通过小步提升口语

触发：本人愿意重复练一个具体任务。
输入：目标对话、已有水平、可用时段与材料。
本轮产物：短练习线索、示范与可选反馈。
可观察结果：有真实尝试和任务相关反馈，不强迫每天加量。

- 把重复连接到真实对话用途；None。
- 先核是否缺材料机会而非意志；None。
- 准备一段当时能用的示范；None。
- 设一个可跳过的小尝试和备用；太短却无学习用途的小动作不当好习惯；不得规定普适21/66天。
- 按实际机会与表现决定保留或换例；None。

### S106-3｜出差打断后重新开始

触发：旧环境线索不再出现。
输入：原目标、当前环境、上次成果和本人意愿。
本轮产物：新线索与恢复版本。
可观察结果：行为能在新环境有条件继续或被合理放下。

- 保留旧成果而不清零进度；None。
- 核本人是否仍需要重复这行为；None。
- 找新环境中真实可观察线索；None。
- 缩小准备与记录负担后试一次；不造补打卡债务；若目标已结束就不为维持连胜继续行为。
- 根据使用价值调整或停止；None。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- E06｜Persistence and fault tolerance：https://docs.langchain.com/oss/python/langgraph/persistence。读取：checkpointer/store distinction, retry boundaries, durable resume and MIT license。
- E13｜Turns and interruption handling：https://docs.livekit.io/agents/logic/turns/。读取：turn detection, adaptive/false interruptions and repository Apache label。
- E17｜Generate editable Office files from templates：https://docxtemplater.com/docs/get-started-node/。读取：Node installation/template loading/generation; exact edition/module license not verified。
- L01｜Habit Agent overview：https://help.reclaim.ai/en/articles/17124978-habit-agent-overview-automate-recurring-routines。读取：2026-10-08 的2.0正文，含创建、规则、冲突、跳过与锁定。
- L08｜Deck options: FSRS and workload：https://docs.ankiweb.net/manual/deck-options。读取：FSRS、Desired Retention、参数/重排与Simulator正文；非整个Anki手册。
- L13｜Creating and Completing Goals：https://help.finchcare.com/hc/en-us/articles/37779940291213-Creating-and-Completing-Goals。读取：官方创建/完成/暂停说明全文。
