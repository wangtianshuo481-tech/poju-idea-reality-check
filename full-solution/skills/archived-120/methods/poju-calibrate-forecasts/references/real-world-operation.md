# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 先冻结可判定事件、预测时点、到期、结算依据和修订；邮件回复概率没有可比分母就不给编造百分比。
2. 保留自动回复、人工回应、岗位推进和最终录用的不同定义；不把同一事件多个修订当独立样本。
3. 只对预测先于结局、到期且明确已结算二元事件算Brier；不明确、取消、缺依据或未到期排除并列原因。指标描述该组记录而非人生破局率。

按需要读取当前个人方法：`poju-build-decision-workspaces`、`poju-run-receipt-workflows`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S014-1｜问邮件回复概率

触发：用户想知道发信成功几率。
输入：对象类型、窗口、已有可比发送记录。
本轮产物：可判定事件与依据范围。
可观察结果：人工回复定义和已到期分母可核。

- 定人工回复截止窗口；打开不当结局。
- 找同受众可比记录；无记录不造概率。
- 核自动回复与退信；混杂先重分类。
- 说明条件变化与主观部分；模型自信不变数据。
- 到期留实际结果；未到期不算失败。

### S014-2｜估计求职推进机会

触发：用户问一个月能否有offer。
输入：岗位、资格、阶段、可比数据。
本轮产物：条件性预测与更新信号。
可观察结果：目标offer与面试邀请不混淆。

- 定义书面offer与时间窗；愿聊不算offer。
- 查当前资格与流程；未知不补符合。
- 找可比样本和分母；名人相似不替代。
- 列会改判断的雇主反馈；无依据保持定性。
- 到期比预测与实际；撤岗与本人退出单列。

### S014-3｜预计试点交付时间

触发：用户要承诺完成日期。
输入：任务依赖、审批、历史时长。
本轮产物：条件化交付窗口和复核点。
可观察结果：外部审批等待不藏进精确日期。

- 定义验收完成状态；只发文件不当完成。
- 查本人可控工作时长；估时注明。
- 分对方数据审批等待；无承诺不填固定值。
- 给条件窗口和提前信号；不能保证日期则不承诺。
- 实际结束核时间偏差；范围变化另记。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- O03｜Smartlead sample webhook payloads：https://helpcenter.smartlead.ai/en/articles/403-how-to-test-a-smartlead-webhook-with-sample-payloads。读取：全文91行；重点事件与is_test。
- O06｜Nylas notification reference：https://developer.nylas.com/docs/reference/notifications/。读取：通知目录L15–87。
- O10｜HubSpot CRM Meetings guide：https://developers.hubspot.com/docs/api-reference/legacy/crm/activities/meetings/guide。读取：创建、属性及turn797095823view3结果字段。
- O11｜Greenhouse Job Board API：https://docs.greenhouse.io/job-board.html。读取：读取职位、验证与提交段。
- O12｜Ashby Job Postings API：https://developers.ashbyhq.com/docs/public-job-posting-api。读取：全文194行；请求与响应字段。
- O19｜Teal Leveraging Job Tracker Tools：https://help.tealhq.com/en/articles/9525013-leveraging-your-job-tracker-tools。读取：全文98行。
