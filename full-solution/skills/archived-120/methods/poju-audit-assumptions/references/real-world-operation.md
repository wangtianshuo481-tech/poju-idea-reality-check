# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 把首薪何时到账、采购决定权、预算和渠道等关键假设做成带来源的待核表；合同或口头兴趣不直接算可用资金。
2. 对最关键未知交可直接询问的稿件或正式条件核验；不为表格完整而要求本人填写无关数据。
3. 发送API成功仅更新服务受理；送达与回应另核。假设失败只修受影响路径，保留已有效成果。

按需要读取当前个人方法：`poju-build-decision-workspaces`、`poju-prepare-and-track-applications`、`poju-run-outreach-conversations`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S004-1｜首薪覆盖房租

触发：用户想依靠新offer付账。
输入：offer、入职日、工资周期、账单。
本轮产物：首薪核验稿与桥接安排。
可观察结果：签约不等于已可用现金。

- 拆入职结算到账前提；首薪日未知不计入。
- 查合同付款条款；没有则询HR。
- 比必要支出与最晚等待日；缺口不用乐观填补。
- 列不靠提前到账的桥接；无支持保留缺口。
- 依确认或到账改预算；不改无关安排。

### S004-2｜兴趣能否支撑采购

触发：用户因合作兴趣想先采购。
输入：沟通原文、资源、预算、决定权。
本轮产物：条件核对稿与前提表。
可观察结果：资源仅在实际承诺后入计划。

- 摘原话及条件；礼貌不等采购意向。
- 核预算和决定权；职位不代授权。
- 列采购失败损失；无报价不造成本。
- 交生效条件明确询问；未同意不下单。
- 按接受附条件拒绝更新；沉默不升级。

### S004-3｜发送成功是否收到

触发：用户想凭API成功催回复。
输入：动作ID、服务回执、事件。
本轮产物：准确发送状态与核查。
可观察结果：接口接受和回复分开。

- 核成功回执含义；本地日志不当服务接受。
- 匹配消息与收件人；别案回执拒收。
- 查退信失败与线程；缺事件不推收件箱。
- 按真实窗口复看；没回不立即再发。
- 按人工回复推进；外出自动回复另记。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- O03｜Smartlead sample webhook payloads：https://helpcenter.smartlead.ai/en/articles/403-how-to-test-a-smartlead-webhook-with-sample-payloads。读取：全文91行；重点事件与is_test。
- O05｜Gmail API Create and send email messages：https://developers.google.com/workspace/gmail/api/guides/sending。读取：发送步骤L93–105与官方方法入口。
- O06｜Nylas notification reference：https://developer.nylas.com/docs/reference/notifications/。读取：通知目录L15–87。
- O10｜HubSpot CRM Meetings guide：https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/meetings/guide。读取：创建、属性及turn797095823view3结果字段。
- O17｜Docusign request a signature by email：https://developers.docusign.com/docs/esign-rest-api/how-to/request-signature-email-remote/。读取：所需输入、OAuth、信封创建与回执段。
- O19｜Teal Leveraging Job Tracker Tools：https://help.tealhq.com/en/articles/9525013-leveraging-your-job-tracker-tools。读取：全文98行。
