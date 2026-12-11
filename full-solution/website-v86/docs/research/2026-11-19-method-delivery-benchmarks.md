# M6：材料到可发布专业方法的官方流程对标

核对日期：2026-11-19。范围为 Sana Learn、Dify Cloud、Coze 国际版及 Leland 的官方帮助、产品页和 Dify 当前许可证。只读公开文档；没有登录竞品、执行模型、发送材料、运行同题测试或检查私有实现。下文“观察”指确实读到的官方说明，不代表独立验证其效果。建议另行标为推断，不能作为我们已经实现的回执。

## 对实施最重要的结论

完整链路必须分清材料、可编辑方法草稿、试用记录、发布快照、学习者作品及改版问题。四个产品各有侧重，不能声称它们都提供了同一种完整教学闭环：Sana 最接近课程编排与提交审核；Dify 的工程测试、发布和正式日志边界清楚；Coze 国际版部分旧功能已下线；Leland 适合借鉴真实专家责任、具体交付与上线审核。

## 官方文档实际支持的流程

| 产品 | 材料到草稿 | 测试与发布 | 学习者／使用者及反馈改版 | 证据边界 |
| --- | --- | --- | --- | --- |
| Sana Learn | 上传 PDF／SCORM，生成结构、卡片或学习目标；先查看候选，再接受或丢弃；允许继续修改 | 编辑者和评论者权限分开，评论可定位文本／卡片；发布时确认描述和可见范围；历史展示发布差异 | 学习者交文字／文件等作品；指定人员审核、通过或退回，可配置重交；课程反馈与完成版本可查看 | 文档未证明作者上传后课程就有效，也未说明必须通过我们要求的五类测试才能发布 |
| Dify Cloud | 以输入、知识检索、模型、工具、分支和输出组织工作流草稿 | 样例测试与中间值调试；草稿、最新发布版和旧版分开；发布更新才影响线上 | 正式日志查看输入输出、节点轨迹、用量和反馈；线上参数可带回编辑器复现，再改草稿发布 | 是应用工程闭环，不自动提供教学量规、学习迁移或真实专家资格核验 |
| Coze 国际版 | App／Workflow 配置输入、system/user 提示及输出 | Test run 检查最终及逐节点结果；资源库 Workflow 有版本号、说明及发布记录，旧版不可直接编辑 | App 引用资源库 Workflow 可绑定特定版并手动升级；Agent 引用会自动采用最新发布版 | App 内工作流本身不记录历史版；Agent Logs／Evaluation 已下线，不能继续宣称旧版完整反馈评测链 |
| Leland | 专家先确认受众和范围，再写课程提纲、模块及视频／PDF／模板等资源，强调可行动成果 | 经专家入口提交；平台质量与合规审核，可能要求改后才上线 | 学习者消费内容或接受具体辅导；有条件的客户评价。具体服务可明确报告、范围和复盘会 | 本轮未证实有面向作者的不可变课程版本、五类试验门或作品反馈自动改版系统 |

Sana 的生成、评论、发布、版本及练习路径见官方帮助。genui{"citation":{"refs":["turn904573961view0","turn611837370view1","turn904573961view1","turn611837370view0","turn999549439view0"]}}
Dify 与 Coze 的上述划分来自当前官方工作流、版本、日志和功能公告。genui{"citation":{"refs":["turn300222561view0","turn230537257view0","turn230537257view1","turn493615830search2","turn300222561search4","turn398644432search1"]}}
Leland 的课程指南给出从范围、结构、提纲、资源制作到提交的流程；政策说明每份提交都审核并可能要求修改。它的服务页和“结果更好”宣传不是本次独立效果证据。genui{"citation":{"refs":["turn611837370view3","turn294520075view0","turn611837370view4"]}}

## 三个不能照搬或沿用旧结论的地方

1. **Sana 的升级语义不同。** 官方说明：给进行中的自学课程添加并发布新卡，会要求该学习者补完；只改已有卡则不改变完成状态。其历史还可按发布版本看差异及学习者完成的版本。我们的 Skill 已要求固定版本，应该保留旧任务原版，再由本人明确采用新版，不能把“不静默升级”误写成 Sana 的现有规则。genui{"citation":{"refs":["turn611837370view2","turn611837370view0"]}}
2. **Coze 国际版有实际下线。** 公告规定 2025-09-17 起停止配置、2025-09-26 起正式停用列出的 Agent Log、Evaluation、Multi-Agent、协作、部分触发等功能。旧文档仍可能被检索到；节点试运行也不等于仍拥有正式 Agent 日志。该结论仅针对国际版公告列出的能力，不扩大为所有 Coze 产品或所有调试能力均不可用。genui{"citation":{"ref":"turn398644432search1"}}
3. **Dify 的版本能力有计划差异。** 2026-10-28 的文档区分草稿、最新和历史发布版；指定发布版的 API 调用、恢复及指定版导出属于付费计划，Sandbox 运行最新发布版。2026-11-06 的 Logs 文档还明确 Workflow／Chatflow 编辑器测试不进入正式日志。不能把开发测试记录当线上用户使用。genui{"citation":{"refs":["turn230537257view0","turn230537257view1"]}}

## 对我们的 M6：具体产品落点与验收

以下是结合现有 ROADMAP M6 和已有教学编排／发布机制提出的实现建议，不是竞品完整能力，也不是本轮已完成声明。

| 可借鉴模式 | 应落在产品里的具体内容 | 最小可复查验收 |
| --- | --- | --- |
| 从目的和材料开始 | 一张作者交付单：作者自述身份、适用者、目标、前提、范围、具体成品、人工支持责任；材料列出所有权／许可、能否用于 AI、能否随方法分享 | 未授权材料不进模型／发布；身份自述与核验分开；没有资料就显示缺口，不能自动补成专家供给 |
| 候选先看再采用 | 用现有编排卡组织行动、为什么做、产物、可观察标准、示例、失败帮助及人工接管；每步可回看原文和作者新增设计 | 引文能回到准确原件／出现位置；引文命中只证明文字存在，不标成方法有效；独立任务不泄露示例答案 |
| 试用与真实使用分开 | 在当前内容哈希下记录正常、缺输入、错误、独立迁移、误用五类试用；保留输入、实际产物、结果、失败理由、谁审核及是否合成 | 改草稿／材料／许可后旧测试不冒充当前；模拟通过、格式通过、模型判断、作者确认和真实学生使用分别显示 |
| 发布是明确后果 | 发布前显示真正的新增／删除／改动、材料分发范围、许可、当前有效试用和作者确认；生成固定发布快照 | 发布后学生活动绑定准确版本；重复点击不重复发布；预览后内容变化须重看；停止提供与撤回授权分别处理 |
| 有作品才有反馈 | 学习者提交准确版本的作品，待审核、通过、退回分开；作者看到获授权的具体反馈与问题位置 | 提交不直接算掌握；评论不能错挂到新稿；老师只看有权查看的作品，不能借改版统计读私人记录 |
| 反馈进入新草稿 | 问题记录关联方法版、步骤、学习者作品版及处理理由；创建下一版草稿，解释这次解决什么，再试用发布 | 旧方法、旧作品和决定保留；新发布不自动迁移旧任务；不能用满意度或使用时长直接证明学习效果 |

### 建议的一条完整首轮验收链

有权使用的真实作者材料 → 作者确认交付单及材料权限 → 形成带引文与量规的方法草稿 → 以真实作品完成五类试用并记录失败 → 作者看准确差异后发布 v1 → 获授权学习者用 v1 提交作品 → 指定人员按量规反馈 → 作者把具体问题写入 v2 草稿并重测 → 发布 v2，v1 任务及作品不变。

工程可以先以明确标为合成的资料和账户验证状态、权限、幂等、竞争及恢复，但这条非 demo 的作者—学习者链不能由伪造教授身份、机器填满的目录、合成模型输出或发布按钮代替。若实际作者、材料许可或学生授权不足，应把工程完成与真实内容供给／效果待验分开记录。

## 与现有实现衔接，避免重复造轮子

只读核对了 `docs/releases/v25-direct-entry-teaching-plan.md`、`docs/releases/v23-skill-release-review.md` 及 `lib/unified/teaching-plan.ts`。已有准确来源摘录、稳定步骤、指导与独立任务、人工评审标准、预览写草稿、固定版本、内容哈希及发布门；这些是应复用的基础。本次没有运行这些历史测试，文档中的通过数不是 M6 新验收。

M6 的主要增量应是把作者交付责任、材料依据／缺口、可复查试用、具体作品、发布说明和下一版处理连成同一条可见工作流。原文与作者设计继续分开；测试、版权声明和身份声明都不能互相替代。保存、查看、编排、格式检查可确定性执行，真正 AI 生成／评价才进入已有费用与权益流程；暂停、未知费用和未确认写入沿用既有规则，不自动追加调用或重新授予材料权限。

## 许可与内容责任

Dify 当前 LICENSE 是附加条件的 Apache 2.0 修改版：可商用并作为其他应用后端，但未经书面授权不能使用其源码运营多租户环境；其定义一个 workspace 为一个 tenant。使用其前端还不得删除／修改相应 Logo 和版权信息。不使用前端的例外只针对品牌条款，不会自动消除多租户条件。M6 可自主实现交互思想，不能直接搬入、改标后当任意多租户 SaaS 上线。本次没有复制、克隆或运行其代码。genui{"citation":{"ref":"turn230537257view2"}}

Leland+ 自身政策要求原创且有作者洞见，禁止未授权转载、未脱敏私人资料及 AI 生成内容，并在发布前审核。这是该平台规则。我们应借鉴明确作者责任、可行动作品、来源和许可审核；是否允许声明清楚的 AI 辅助草稿由本产品规则决定，不能把 AI 草稿假称专家原创。没有复制其模板、课程或付费内容。genui{"citation":{"ref":"turn294520075view0"}}

## 可直接复核的官方链接

| 来源 | 当前读取范围／时效 |
| --- | --- |
| [Sana Generate from file](https://help.sana.ai/en/articles/104553-generate-from-file) | 上传、生成、候选接受／放弃；页面日期 2026-10-16 |
| [Sana reviewer guide](https://help.sana.ai/en/articles/178727-quick-guide-in-create-for-reviewers) | 发布前评论权限、文字定位及解决评论；页面日期 2025-12-16 |
| [Sana publishing](https://help.sana.ai/en/articles/111082-course-settings-and-publishing) | 可见范围、描述、课程反馈与发布；页面日期 2026-10-16 |
| [Sana version history](https://help.sana.ai/en/articles/96820-version-history) | 发布差异、完成版本、恢复为副本；页面日期 2026-09-10 |
| [Sana learner update effects](https://help.sana.ai/en/articles/118546-how-editing-a-course-affects-learners) | 学习者进度影响；当前打开页显示约两周前更新，与搜索摘要旧日期不同，以当前正文为准 |
| [Sana Exercises](https://help.sana.ai/en/articles/32545-exercises) | 作品提交、人工审核、待审、失败重交；页面日期 2025-08-06 |
| [Dify Workflow Studio](https://www.dify.ai/workflows) | 产品级搭建／测试／发布概览；能力宣传不等于独立实测 |
| [Dify version control](https://docs.dify.ai/en/cloud/use-dify/build/version-control) | 草稿、发布、计划差异；页面更新 2026-10-28 |
| [Dify Logs](https://docs.dify.ai/en/cloud/use-dify/monitor/logs) | 正式日志、评价、复现及测试排除；页面更新 2026-11-06 |
| [Dify LICENSE](https://github.com/langgenius/dify/blob/main/LICENSE) | 本次读取 main 的现行文本，未锁定可复用代码版本，后续若采用代码需对准具体提交再核许可 |
| [Coze App quickstart](https://www.coze.com/open/docs/guides/app_quickstart1) | 输入、提示、测试与发布教程 |
| [Coze workflow versions](https://www.coze.com/open/docs/guides/workflow_version) | 资源库版与 App 内流程差异、引用及升级语义 |
| [Coze decommissioning announcement](https://www.coze.com/open/docs/guides/announcement_decommissioning) | 2025-09-26 生效的列明功能下线；不能用旧日志／评测说明抵消本公告 |
| [Leland content/course guide](https://intercom.help/leland-coach-support-hub/en/articles/11726932-leland-content-course-guide) | 受众、提纲、成品及提交；页面日期 2026-08-13 |
| [Leland content policies](https://intercom.help/leland-coach-support-hub/en/articles/12757847-leland-policies) | 作者所有权、材料质量和上线审核；页面日期 2026-06-08 |
| [Leland review rules](https://intercom.help/leland-coach-support-hub/en/articles/11067055-how-do-clients-submit-reviews) | 实际 session／活动后的评价条件；页面日期 2026-06-08 |
| [Leland custom offerings](https://intercom.help/leland-coach-support-hub/en/articles/12862708-create-compelling-custom-offerings) | 明确服务范围和交付；不采用其销售效果数字作独立证据；页面日期 2026-08-13 |
| [Leland+ content policies](https://intercom.help/leland-coach-support-hub/en/articles/11788553-leland-policies) | 内容标准、许可与提交审核；精确链接应以课程指南内 Policies 跳转为准 |
| [Leland client reviews](https://intercom.help/leland-coach-support-hub/en/articles/11067055-how-do-clients-submit-reviews) | 有效客户评价条件及审核；页面日期 2026-06-08 |

Coze 若直接打开返回 JavaScript 空壳，本轮相关正文取自搜索工具抓取的同一官方 URL；这是公开文档核对，不能称已亲手使用了登录后产品。Leland 没读到的固定版本／自动改版机制只标为本次未证实，不据此断言该产品绝对没有。
