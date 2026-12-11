# 升学 Agent 工作台对标与实现

本次直接查阅官方页面，重点是可操作的任务闭环。公开宣传不等于已经验证第三方登录后的完成率；本项目也不宣称已复制第三方闭源后端。

| 一手来源 | 对照机制 | 本次实际实现 |
| --- | --- | --- |
| [WorkBuddy 结果查看](https://www.workbuddy.cn/docs/workbuddy/Results) | 同一任务旁集中预览成果和文件 | 成果、执行、来源三个区域，实际持久化草稿的预览、浏览器内编辑、复制和下载 |
| [WorkBuddy 任务对话](https://www.workbuddy.cn/docs/workbuddy/Conversation) | 同一任务持续补充要求和加工产物 | 在原对话继续修改选中草稿，保留未发送的文字，不自动提交 |
| [WorkBuddy 新建任务](https://www.workbuddy.ai/docs/zh/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Task-Bar) | 从自然语言目标开始 | 四种实际任务入口；未选定学校也能搜索、读候选并研究官网 |
| [StudyKaru 调研方式](https://www.studykaru.com/how-ai-research-works) | 区分目录、实际官网读取及来源日期 | 工具回执、官方链接、实际读取时间、部分读取标记；候选版本依赖随草稿保留 |
| [GradMate](https://www.gradmate.ai/) | 从背景到导师联系和文书草稿 | 联系邮件、研究计划、申请清单和比较草稿；本人继续审阅和发送 |
| [Ivyward](https://tryivyward.com/) | 档案复用、减少重复询问、审阅成果 | 保留现有授权档案和本人文件机制；输出草稿不冒充已报名或校方已受理 |

当前检索仍是站内日本学校、研究室和导师目录。官网读取以服务器提供的已记录来源为起点，可以继续读取同机构实际发现的链接。未实现无限全网搜索、邮箱连接或正式出愿代提交。现有研究资料ZIP属于早期产品背景，不覆盖本次现有源码与用户最新指令。
