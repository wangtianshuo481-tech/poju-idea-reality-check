# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 把超载、等待他人、任务低价值等解释写成会给出不同可观察结果的矩阵；先用已有任务/日历记录，不为证明解释增加负担。
2. 陌生联系未回复时将目标不匹配、内容、未送达及观察窗拆开；首次改变少量条件，不能用一个回复支持所有解释。
3. 复习变差区分记忆、自评和题目变化，保留原答案、支持和未见题状态。脚本只建可核工作产物，不认证机制或因果。

按需要读取当前个人方法：`poju-build-decision-workspaces`、`poju-run-receipt-workflows`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S048-1｜总错过截止是超载还是等人

触发：用户认为是拖延。
输入：最近三项任务的依赖和时窗。
本轮产物：两解释的预测矩阵与一次核查。
可观察结果：下步取决于可区分的证据。

- 定义同一截止未达现象；不同任务不硬合并。
- 列超载与材料等待解释；多因可能并存。
- 找两者预期不同的记录；两者都预测没交则不区分。
- 核可用时间与资料到达；缺记录不补零。
- 按结果调整负担或催件路径；不可辨则交共同有效准备。

### S048-2｜联系陌生人无回复是对象还是信息

触发：用户想立刻重写全部邮件。
输入：原名单、邮件版本和送达状态。
本轮产物：触达机制假设与有限观察计划。
可观察结果：明确需收集哪个回执而非盲目加发送量。

- 区分未送达和未回应；无回复不推拒绝。
- 列对象不对与提议不清；不得替对方编动机。
- 预先写不同可观察信号；打开像素不能证明兴趣。
- 保持一个条件再检查；同时全改无法归因。
- 用实际回复更新假设；观察不足不编回复概率。

### S048-3｜复习变差是忘记还是错误自评

触发：用户一直按Hard但说没想起。
输入：题目历史、本人解释和当前标准。
本轮产物：评分语义与记忆困难对照。
可观察结果：将复习数据与真实表现对齐。

- 定义回忆成功的实际含义；自信不能替正确作答。
- 列遗忘和标签误用；两者可同时存在。
- 让本人先做一题再看答案；已看答案标受支持。
- 核Again/Hard语义；未知不批量改历史。
- 据观察修正未来记录；不把一个标签当人格诊断。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- K07｜AI Reply Agent具体审核流程：https://helpcenter.smartlead.ai/en/articles/431-what-is-the-ai-reply-agent-and-how-does-it-work。读取：完整97行操作文字；未观看视频。
- K08｜Master Inbox查找回复与跟进前复核：https://helpcenter.smartlead.ai/en/articles/168-how-to-find-and-filter-replies-in-master-inbox。读取：完整87行教程文字。
- K09｜AI Reply Agent设置与控制：https://help.instantly.ai/en/articles/11774076-ai-reply-agent。读取：已读设置、HITL/Autopilot、活动范围、预算、附件和Activity Feed等段。
- L02｜Tasks and MCP scheduling operations：https://help.reclaim.ai/en/articles/16558552-tasks-overview-decide-what-to-work-on-when。读取：Tasks正文及MCP、Buffer、Overload 2.0正文。
- L08｜Deck options: FSRS and workload：https://docs.ankiweb.net/manual/deck-options。读取：FSRS、Desired Retention、参数/重排与Simulator正文；非整个Anki手册。
- O03｜Smartlead sample webhook payloads：https://helpcenter.smartlead.ai/en/articles/403-how-to-test-a-smartlead-webhook-with-sample-payloads。读取：全文91行；重点事件与is_test。
- O04｜Google Email sender guidelines：https://support.google.com/mail/answer/81126?hl=en。读取：官方指南的全发送者与批量发送者要求段。
