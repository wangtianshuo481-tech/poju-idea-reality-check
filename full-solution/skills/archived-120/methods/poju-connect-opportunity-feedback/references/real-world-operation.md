# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 机会卡必须到当前正式入口、资格/地区/截止和可用申请稿；仅搜索命中或相似度不能作已适合。公开职位/资助读接口缺提交权时用正式applyURL。
2. 对方愿意试用后先约定范围、交付物和接收者，分别追踪稿件、试用、实际采用与付款。被赞赏不是已成交。
3. 将世界反馈精确回应给本人：原话、来源、时间和因此改变哪一步。应收不是到账；温暖鼓励不制造认可。

按需要读取当前个人方法：`poju-prepare-and-track-applications`、`poju-run-outreach-conversations`、`poju-coordinate-meetings-and-promises`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S107-1｜发现一个新岗位或合作入口

触发：市场有变化可能适合当前路线。
输入：官方入口、资格、截止时区、本人现有材料。
本轮产物：适配说明与一份申请/询问稿。
可观察结果：用户得到真实可核入口与可用成品，而非无关好消息。

- 核原始发布和最后查阅时间；None。
- 逐项对本人条件与必要门槛；None。
- 指出变化影响哪条实际路线；None。
- 准备当前最小可用材料并核总投入；有岗位不等于符合资格；过期撤回则停旧动作而保留作品。
- 按本人授权及真实工具处理下一动作；None。

### S107-2｜对方愿意试用作品

触发：有回复但还不知道是否算认可。
输入：对方原文、当前作品、试用标准与时段。
本轮产物：试用交付和真实反馈记录。
可观察结果：认可具体到对象行为与内容，下一步有据。

- 区分礼貌兴趣与明确试用承诺；None。
- 核接收对象与真实可交范围；None。
- 按标准准备样本或说明；None。
- 保存递交和试用结果的独立状态；已发不当已用；试用不保证购买录用或长期净收益。
- 用具体反馈鼓励并修改下一步；None。

### S107-3｜项目有应收但尚未到账

触发：用户想把正向进展计入财务安排。
输入：合同/发票、服务回执、实际到账和成本。
本轮产物：应收/已付/净收益分列。
可观察结果：现实反馈被准确记录，现金计划未靠未到账收入。

- 核付款承诺与实际业务记录；None。
- 分应收已付款手续费和其他成本；None。
- 保存未知到账状态不改可用现金；None。
- 按约定准备有限核询或等待；付款不自动证明净收益；查询没查到不作未付款定论。
- 到账后再更新当前资金条件；None。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- E03｜CitationQueryEngine example：https://developers.llamaindex.ai/python/examples/query_engine/citation_query_engine/。读取：notebook setup/chunk granularity/source_nodes inspection and core license。
- E08｜Sessions / restrict tool access：https://docs.composio.dev/docs/sessions/tool-access。读取：session allowlist, empty-list semantics, resume input requests, legacy direct-execution note, SDK README license。
- E15｜Online/offline eval and trace-to-dataset loop：https://langfuse.com/docs/evaluation/overview。读取：evaluation overview and license exception from repository。
- E17｜Generate editable Office files from templates：https://docxtemplater.com/docs/get-started-node/。读取：Node installation/template loading/generation; exact edition/module license not verified。
