# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 交接核当前事项、输入修订、目标对象、正文和附件指纹。旧邮件稿仍可留档，但不能因为正文可读就覆盖新目标或新编辑。
2. 改期与取消回调核同一booking和事件顺序；撤回材料要重核派生稿。回执校验合格仍不证明正文主张真实或用户已获益。
3. 只交回当前可用产物、真实可核状态、阻塞和下一分支；缺权限或能力按原任务返还，不新增用户问卷。

按需要读取当前个人方法：`poju-run-receipt-workflows`、`poju-make-editable-deliverables`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S018-1｜旧邮件草稿回到新目标

触发：用户改方向后异步结果迟到。
输入：事项、目标版本、草稿、允许更新。
本轮产物：保留但不误采纳的迟到稿。
可观察结果：旧稿不覆盖新决定。

- 读宿主当前目标版本；不信模型声明。
- 核结果事项和输入版；别案直接拒收。
- 对照正文收件人和附件；字段对正文不一致待修。
- 保旧产物和失效原因；不删除有用工作。
- 只交适用片段或新任务；不沿旧授权外发。

### S018-2｜改期与取消回调交接

触发：会议已改期又收到旧事件。
输入：booking ID、新旧时间、回调签名。
本轮产物：当前会议状态补丁。
可观察结果：乱序事件不回退最新预约。

- 验证通道与签名；不符不采。
- 按booking关联原事项；未知ID先核。
- 比较事件和资源版本；旧事件不覆新。
- 核新时段预算与提醒；冲突保待定。
- 写有expected_version补丁；冲突留产物交协调。

### S018-3｜引用材料撤回后接收结果

触发：方案使用了已撤销来源。
输入：来源指纹、读时范围、当前权限。
本轮产物：受影响引用与局部重核单。
可观察结果：旧回执不继续认证新文件。

- 比检索时正文指纹；同ID改内容视失效。
- 核当前用途和授权；撤回禁继续取。
- 定位依赖此来源主张；无关部分继续。
- 保草稿但去失效证据；不以摘要继续泄漏。
- 重核后交允许更新；未核不报事实确认。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- E04｜Retraction Watch data documentation：https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/。读取：daily-updated CSV, fields and correction/retraction scope。
- E06｜Persistence and fault tolerance：https://docs.langchain.com/oss/python/langgraph/persistence。读取：checkpointer/store distinction, retry boundaries, durable resume and MIT license。
- E11｜Temporal context graph / provenance：https://github.com/getzep/graphiti。读取：README temporal facts/episodes/provenance/hosting boundary and Apache label。
- O05｜Gmail API Create and send email messages：https://developers.google.com/workspace/gmail/api/guides/sending。读取：发送步骤L93–105与官方方法入口。
- O07｜Cal.com Create a booking API v2：https://cal.com/docs/api-reference/v2/bookings/create-a-booking。读取：创建、响应与头字段；另用turn797095823view2定位。
- O08｜Cal.com Webhooks：https://cal.com/features/webhooks。读取：全文88行。
