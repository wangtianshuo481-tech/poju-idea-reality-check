# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 读取与动作、版本和外部ID相符的真实回执；自动回复、人工回复、预约、到会、采用及获益不合并。重复事件只计一次。
2. AI完成作品可记协助交付，本人未尝试则能力未知；本地程序通过只记工程行为，不记真人成长。
3. 原阶段结果没提高但避免损失时如实保留获益与代价；缺资料不扣分。只有带基线与可比观察才能继续讨论变化归因。

按需要读取当前个人方法：`poju-run-receipt-workflows`、`poju-build-decision-workspaces`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S084-1｜邮件后有了回复

触发：用户问这是否算取得突破。
输入：原邮件、线程、对方原文及时间。
本轮产物：回复类型与当前可用下一稿。
可观察结果：用户知道确切推进到了哪一步以及下一步为何改变。

- 关联原动作并去重线程事件；None。
- 分收件确认模糊兴趣拒绝和明确约定；None。
- 只引用对方实际说过的内容；None。
- 按约定准备下一成果并核负担；自动回复或礼貌致谢不算实质机会；沉默仍未知。
- 记录后续采用或等待而不提前报成功；None。

### S084-2｜AI写好了作品但本人还不会

触发：需要复盘这次帮助有何价值。
输入：AI产物、本人改动、实际使用和学习意愿。
本轮产物：交付/本人表现/外部结果分列记录。
可观察结果：交付价值与本人能力证据都没有被混淆。

- 确认产物由谁完成及允许支持；None。
- 记录是否实际使用而非只生成；None。
- 若本人想学再约一项独立尝试；None。
- 保留工具帮助的价值并记录成本；没有本人过程不从高质量成品推断掌握；拒测不记失败。
- 只在可比任务下讨论能力变化；None。

### S084-3｜阶段结果没有变好但减少了损失

触发：用户选择暂停以守住生活底线。
输入：原底线、实际成本、保存成果和当前选择。
本轮产物：代价与保全成果的阶段复盘。
可观察结果：现实状态诚实可见，下一步依据具体而非强求上升。

- 核原目标与实际观测时间窗；None。
- 列发生的损失收益和未知；None。
- 分清AI建议与其他支持共同影响；None。
- 保留用户选择并说明为何维持或换路；不能把收入下降改成分数上升掩盖；也不把合理暂停自动记能力差。
- 用真实新信息设置下一复看条件；None。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- E08｜Sessions / restrict tool access：https://docs.composio.dev/docs/sessions/tool-access。读取：session allowlist, empty-list semantics, resume input requests, legacy direct-execution note, SDK README license。
- E15｜Online/offline eval and trace-to-dataset loop：https://langfuse.com/docs/evaluation/overview。读取：evaluation overview and license exception from repository。
- E17｜Generate editable Office files from templates：https://docxtemplater.com/docs/get-started-node/。读取：Node installation/template loading/generation; exact edition/module license not verified。
