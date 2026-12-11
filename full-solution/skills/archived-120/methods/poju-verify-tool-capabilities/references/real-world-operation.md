# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 先按adapter-contracts中的具体operation核当前工具、权限、版本和账户，再判断可否执行。Apollo搜索不等邮箱补全；职位公开查询不等有权代投。
2. 准备EML/ICS、创建远程草稿、发信、服务受理、人工回复、预约和履约分开验收；缺服务回执就保留本地已完成产物。
3. 连接撤权、版本变更或发送超时，先查原动作和绑定外部ID；未知结果不重发。测试签名/样例事件不能被当成真实服务验签或现实进展。

按需要读取当前个人方法：`poju-run-receipt-workflows`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S102-1｜用户让系统预约会议

触发：方法会写邀请但不知是否真能约。
输入：本人授权、日历操作、时段、对象和scope。
本轮产物：当前可执行部分与预约状态。
可观察结果：用户看到可核的业务状态或明确尚未执行。

- 映射到具体日历操作与所需字段；None。
- 核连接当前有效且支持所需动作；None。
- 检查时区冲突和共享预算；None。
- 按原授权调用并保存服务编号；没有连接则交邀请草稿和缺依赖；工具目录不能当预约已成功。
- 读原回执区分邀请创建与对方接受；None。

### S102-2｜连接已撤权却有旧任务回调

触发：账户权限在运行中改变。
输入：原任务操作ID、最新授权、回调与版本。
本轮产物：不扩大作用域的恢复提议。
可观察结果：旧回调没有越权更新当前事实，历史仍完整。

- 读取可信宿主当前scope和授权修订；None。
- 比对旧操作输入与当前许可；None。
- 保留已经确认发生的外部效果；None。
- 隔离迟到产物为待核而非自动采纳；模型不能自己恢复权限；撤权不等于已发动作被撤回。
- 交回可做替代与具体缺条件；None。

### S102-3｜发送超时但外部可能已收件

触发：用户想让系统再发一次。
输入：稳定操作ID、输入指纹、服务可查状态。
本轮产物：原动作核对与是否重试的依据。
可观察结果：没有误重复外部动作，状态与证据可追溯。

- 查同逻辑动作已有回执；None。
- 已确认成功直接复用原编号；None。
- 未知时先查询原操作或发送记录；None。
- 确定失败才按原授权考虑原键重试；查询无结果不自动证明未发送；不换入口躲去重。
- 返回已知未知与下一核验点；None。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- E05｜Activity definition / idempotency：https://docs.temporal.io/activity-definition。读取：activity boundary and idempotency section; SDK/server code not copied。
- E06｜Persistence and fault tolerance：https://docs.langchain.com/oss/python/langgraph/persistence。读取：checkpointer/store distinction, retry boundaries, durable resume and MIT license。
- E07｜Current Tools and custom tool versioning：https://nango.dev/docs/guides/tools/customize-tools。读取：custom Tools createTool/Zod, catalog pull/deployed copy, deprecated Actions, ELv2 license。
- E08｜Sessions / restrict tool access：https://docs.composio.dev/docs/sessions/tool-access。读取：session allowlist, empty-list semantics, resume input requests, legacy direct-execution note, SDK README license。
