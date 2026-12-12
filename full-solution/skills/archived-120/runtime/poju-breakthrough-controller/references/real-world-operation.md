# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 当前请求是询问信就直接交完整询问信；不要先完成整套诊断。按当前卡点读取原方法对应场景，再接联系、申请、练习等必要执行职责。
2. 遇拒信和低容量先保留可用作品与真实回应，改稿、缩小或暂停；无回复不被解释成个人能力低。前台只呈现本轮成果与一个后续分支。
3. 本次场景执行层按精确名称解析当前个人入口，不以历史modules内嵌副本覆盖本层。原108项方法继续提供判断内容，新增执行层不改用户既有目标、权限或事实。

按需要读取当前个人方法：`poju-operate-real-world-scenarios`、`poju-make-editable-deliverables`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S008-1｜用户只要询问信

触发：用户不愿再讲背景。
输入：已知目标、对象、必要事实。
本轮产物：完整可编辑正文。
可观察结果：不强制问卷且未发送状态准确。

- 识别只要稿意图；不强开访谈。
- 提取必要已授权事实；缺项留空。
- 交针对接收者完整稿；不外披敏感背景。
- 核共同准备预算；不擅建联系任务。
- 保存同一产物版本；草稿不记接收。

### S008-2｜改目标后接着走

触发：不求职只完成当前项目。
输入：旧计划、本人新目标、成果。
本轮产物：局部修订与保留成果。
可观察结果：旧提醒停止但作品不清空。

- 记新目标确认时间；考虑不等决定。
- 查旧动作依赖；无关不重跑。
- 保本人编辑和作品；不退回占位句。
- 停不适用待执行动作；已有效果仍查原ID。
- 交项目当前一成果；不增多线任务。

### S008-3｜拒信后容量仅十分钟

触发：用户有明确拒绝和限时。
输入：原线程、拒绝、时间、旧稿。
本轮产物：停止旧接洽与可用替代稿。
可观察结果：不再催同一人且保已有成果。

- 原文区分拒绝没回；模糊留未知。
- 停依赖接受的动作；已发送保事实。
- 只加载替代入口主责；不全盘访谈。
- 交十分钟有用修订；准备记录也计时。
- 存变更与线程状态；换路不算获机会。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- O03｜Smartlead sample webhook payloads：https://helpcenter.smartlead.ai/en/articles/403-how-to-test-a-smartlead-webhook-with-sample-payloads。读取：全文91行；重点事件与is_test。
- O05｜Gmail API Create and send email messages：https://developers.google.com/workspace/gmail/api/guides/sending。读取：发送步骤L93–105与官方方法入口。
- O14｜Attio Configuring webhooks：https://docs.attio.com/rest-api/guides/webhooks。读取：创建、过滤与接收指导。
- O19｜Teal Leveraging Job Tracker Tools：https://help.tealhq.com/en/articles/9525013-leveraging-your-job-tracker-tools。读取：全文98行。
- O20｜Teal Contacts Tracker：https://help.tealhq.com/en/articles/9509581-getting-started-contacts-tracker。读取：全文70行。
