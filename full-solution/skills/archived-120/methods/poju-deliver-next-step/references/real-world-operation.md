# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 把‘去联系/去申请/去学习’改成当轮能用的完整稿、待核字段或练习题；给具体对象、用途、当前版本及本人需要投入的时间。
2. 只剩十分钟时准备一个仍有信息价值的成果，不把45分钟整项任务改称十分钟能完成。用户可以跳过，且不累积补打卡债。
3. 需要等待时在稿件内保留复看条件、截止、总联系上限和停止分支；缺账户先交文件与正式手动路径，不写‘已发送’。

按需要读取当前个人方法：`poju-make-editable-deliverables`、`poju-run-outreach-conversations`、`poju-coordinate-daily-capacity`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S031-1｜向合作方核范围

触发：用户需要马上能用的询问。
输入：对象、旧约定、未知范围、时间。
本轮产物：完整核询邮件。
可观察结果：只有必要问题且状态是草稿。

- 取旧稿原句及条件；没有原稿不虚构旧承诺。
- 选最能解除阻塞的问题；不把所有未知一次问完。
- 完成可复制正文；敏感背景不外披。
- 把等待拒绝窗口写进安排；无依据日期标提议。
- 存产物并按原授权交工具；未发不标收到。

### S031-2｜作品集只剩十分钟

触发：用户容量很低仍想推进。
输入：已有作品、接收标准、十分钟。
本轮产物：一段可用作品说明。
可观察结果：小动作有实际用途且含准备成本。

- 先保必要到期责任；不强加新任务。
- 从现有作品选可改片段；不要求从零重做。
- 交说明正文而非只说去写；未知经历留空。
- 合并准备记录入十分钟；超限删无关项。
- 标何信号值得继续；没回复可停不日催。

### S031-3｜当前最好是等待

触发：用户提交后焦虑要再联系。
输入：提交回执、正式周期、截止、上限。
本轮产物：有理由等待安排和替代准备。
可观察结果：等待不被判失败，也不自动加提醒。

- 查提交真实状态；没回执先核原操作。
- 取正式周期和对方窗口；无依据标可改提议。
- 给接收拒绝临期分支；沉默保未知。
- 交不依赖回复的有用准备；容量不足允许休息。
- 保复看触发而非擅建任务；主动联系需原授权。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- O03｜Smartlead sample webhook payloads：https://helpcenter.smartlead.ai/en/articles/403-how-to-test-a-smartlead-webhook-with-sample-payloads。读取：全文91行；重点事件与is_test。
- O05｜Gmail API Create and send email messages：https://developers.google.com/workspace/gmail/api/guides/sending。读取：发送步骤L93–105与官方方法入口。
- O06｜Nylas notification reference：https://developer.nylas.com/docs/reference/notifications/。读取：通知目录L15–87。
- O19｜Teal Leveraging Job Tracker Tools：https://help.tealhq.com/en/articles/9525013-leveraging-your-job-tracker-tools。读取：全文98行。
