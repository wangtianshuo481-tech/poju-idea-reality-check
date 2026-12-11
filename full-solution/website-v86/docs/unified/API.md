# 统一工作台接口（/api/v2）

由 `lib/server/unified/api.ts` 的路由表生成（2026-11-12），共 123 个（含此前漏写的两条：从导出文件恢复的预览和恢复；2026-11-12 续八新增 6 个：网址导入、GitHub 导入技能、来源授权确认、GitHub 状态、GitHub 发布预览与发布；续九新增 10 个：分身指导；续十新增 6 个：和分身对话、分身圆桌、提醒的日历文件、按原文结构拆步骤）。

- 所有接口都先经过 `worker/index.ts` 的仅所有者访问检查，再由 `app/api/[[...path]]/route.ts` 检查身份头和同源，最后进入路由表。
- 回答一律是 `{data, error, request_id}`。错误代码见 `lib/unified/errors.ts`。
- 会启动长任务的写操作必须带 `Idempotency-Key`：同一个键加同样的内容，返回第一次的结果；同一个键配上不同的内容会被拒绝。
- 示例空间：在请求头带 `x-poju-space: demo`；GET 请求也可以用 `?space=demo`。
- 请求和回答的格式以 zod schema 为准，写在各模块文件开头（`lib/server/unified/*.ts` 和 `lib/unified/*-schemas.ts`、`skill-schema.ts`、`explore-logic.ts`）。

## 事项与授权

- `GET /api/v2/cases`
- `POST /api/v2/cases`
- `GET /api/v2/cases/:id`
- `PATCH /api/v2/cases/:id`
- `GET /api/v2/cases/:id/context`
- `POST /api/v2/cases/:id/links`
- `DELETE /api/v2/cases/:id/links/:consentId`
- `POST /api/v2/cases/:id/snapshots`
- `GET /api/v2/cases/:id/search`

## 关于我的资料

- `GET /api/v2/profile/facts`
- `POST /api/v2/profile/facts`
- `PATCH /api/v2/profile/facts/:id`
- `DELETE /api/v2/profile/facts/:id`

## 资料库

三个产品分开以后（2026-11-13），每份资料记下它是在哪个产品里添加的，每个产品只列自己的资料；按编号授权给分身、计划、技能不受影响。

- `GET /api/v2/materials` — 每份资料带 `origin`：`poju`、`teach`、`selves`，或 `null`（分开之前加的）。分开之前加的、被某个技能用到的资料算 `teach`
- `POST /api/v2/materials/upload-url`（另接受视频字幕 .srt/.vtt 和网页 .html；可选字段 `product`：`poju` / `teach` / `selves`）
- `POST /api/v2/materials/from-url` — 可选字段 `product`，同上。按链接导入：网页正文、PDF（文字在浏览器里读取）、字幕文件、纯文本；视频网页、内网地址、需要登录或付费的网页一律拒绝
- `POST /api/v2/materials/:id/process`
- `GET /api/v2/materials/:id`
- `POST /api/v2/materials/:id/download-url`
- `DELETE /api/v2/materials/:id`

## 资料库（上传原文件）

- `PUT /api/v2/uploads/:token`

## 资料库（下载原文件）

- `GET /api/v2/files/:token`

## 工作台与设置

- `GET /api/v2/health`
- `GET /api/v2/workbench`
- `GET /api/v2/settings/budget`
- `PUT /api/v2/settings/budget`
- `GET /api/v2/usage`

## 站内提醒

- `GET /api/v2/notices`
- `POST /api/v2/notices/:id/read` — 标为已读（不算“打开”）
- `POST /api/v2/notices/:id/open` — 打开这条提醒时记录“已打开”（提醒分层记录只认它，v3 G07）

## 导出与删除

- `GET /api/v2/account/export`
- `GET /api/v2/account/deletion-preview`
- `POST /api/v2/account/delete`
- `POST /api/v2/account/import-preview` — 预览一份导出文件能否恢复（只能恢复到空的工作台）
- `POST /api/v2/account/import` — 从导出文件恢复（需要 confirm:true；原文件不在导出里，恢复后只有文字）

## 示例空间

- `POST /api/v2/demo/seed`

## 后台任务

- `GET /api/v2/jobs/of/:id`

## 探索方向

- `GET /api/v2/explorations`
- `POST /api/v2/explorations/understand`
- `POST /api/v2/explorations`
- `GET /api/v2/explorations/:id`
- `PATCH /api/v2/explorations/:id`
- `POST /api/v2/explorations/:id/understand`
- `GET /api/v2/explorations/:id/estimate`
- `POST /api/v2/explorations/:id/cancel`
- `GET /api/v2/explorations/:id/branches`
- `GET /api/v2/explorations/:id/events`
- `GET /api/v2/explorations/:id/report` — 2026-11-15（Q01–Q03）起另有：`verifyFirst`（先验证哪件事、怎么做、要花多少、每种结果改变哪些路线；`from` 为 `diagnosis` 或退回到排第一的路线自己的第一步时为 `route`）；每条路线的 `conditionsLive`（已满足 / 卡住 / 待核，每条带依据：本人的话或这次的主张及第一个算数的来源，`link` 打开原文对应段落）；每条主张的 `groups`（按出处分组，转载和原文算一组）；每个来源的 `exclusion`（不计入的理由：日期过旧、网页自己写明的地区 / 时间 / 人群不符）和 `link`
- `POST /api/v2/explorations/:id/priorities`
- `POST /api/v2/explorations/:id/export`
- `GET /api/v2/explorations/:id/exports/:exportId`
- `POST /api/v2/explorations/:id/revise`
- `GET /api/v2/explorations/:id/receipts` — 回执和决策包历史（v3 B08，2026-11-14）
- `POST /api/v2/explorations/:id/receipts` — 记录一条回执并返回它的影响（需要 Idempotency-Key）；不调用 AI，什么都还没改
- `GET /api/v2/explorations/:id/receipts/:receiptId/preview` — 这条回执现在的影响、采用后仍未解决的点、指纹
- `POST /api/v2/explorations/:id/receipts/:receiptId/apply` — 采用（需要 Idempotency-Key 和预览的指纹）：在旧决策包旁边冻结一个新的；指纹不对回 409
- `POST /api/v2/explorations/:id/receipts/:receiptId/withdraw` — 撤回还没采用的回执
- `GET /api/v2/explorations/:id/packages/:packageId` — 某一版决策包，原样（页面上「打开这一版」读它）；2026-11-15 起每条冻结的路线带 `conditions`、`tradeoff` 和 `depHash`（它所依据的主张状态、硬约束、条件和第一步的指纹：回执没碰到的路线，指纹不变）
- `GET /api/v2/explorations/:id/packages/:packageId/download` — 下载这一版（JSON）
- `GET /api/v2/explorations/:id/candidates/:candidateId/talk` — 和一个分身的对话（续十）：每一问每一答、依据、它不知道的、建议先做的
- `POST /api/v2/explorations/:id/candidates/:candidateId/talk` — 问这个分身一句（需要 Idempotency-Key）；后台任务调用一次 AI，探索结束后才能问，一次一句
- `GET /api/v2/explorations/:id/roundtables` — 分身圆桌：上桌的分身（通过硬约束、按排序最多 6 个）、预计调用次数、历次圆桌
- `POST /api/v2/explorations/:id/roundtables` — 开一轮圆桌（需要 Idempotency-Key）：每个分身发言一次，再一次调用回应质疑；不是证据，不改排序

## 提醒

- `GET /api/v2/reminders`
- `POST /api/v2/reminders`
- `PATCH /api/v2/reminders/:id`
- `DELETE /api/v2/reminders/:id`
- `GET /api/v2/reminders/:id/calendar` — 这条提醒的日历文件（iCalendar，.ics）：页面拿到后由浏览器保存，导入手机或电脑日历；不发到任何外部服务（续十）

## 行动指导

- `GET /api/v2/guidance`
- `POST /api/v2/guidance`
- `POST /api/v2/guidance/recommend`
- `POST /api/v2/guidance/from-candidate` — `confirm:false` 预览；`confirm:true` 需要 Idempotency-Key 和预览的 `scopeHash`
- `POST /api/v2/guidance/from-candidate/preview` — 两阶段交接的预览（v3 B07）：要带入的内容、不带入的内容、指纹；2026-11-15（Q04）起列出本人的处境条目 `facts`（逐条可去掉）、`caseVersion`，指纹也覆盖事项版本和这些条目
- `POST /api/v2/guidance/from-candidate/commit` — 按预览确认（需要 Idempotency-Key 和 `scopeHash`）；路线、决策包、核对、资料或事项（例如在另一台设备上改过）变了回 409，什么都不建。`include.factIds` 列出要带的处境条目（不列就一条都不带），`include.whyFits:false` 不带“为什么适合你”；没带的条目不进计划，也不发给生成步骤的 AI
- `GET /api/v2/guidance/:id`
- `POST /api/v2/guidance/:id/steps`
- `POST /api/v2/guidance/:id/regenerate`
- `POST /api/v2/guidance/:id/materials`
- `POST /api/v2/guidance/:id/attempts`
- `POST /api/v2/guidance/:id/attempts/:attemptId/review`
- `POST /api/v2/guidance/:id/steps/:stepId/start`
- `POST /api/v2/guidance/:id/steps/:stepId/draft`
- `POST /api/v2/guidance/:id/steps/:stepId/self-report`
- `POST /api/v2/guidance/:id/steps/:stepId/human-review`
- `POST /api/v2/guidance/:id/steps/:stepId/skip`
- `POST /api/v2/guidance/:id/steps/:stepId/unskip`
- `POST /api/v2/guidance/:id/steps/:stepId/block`
- `POST /api/v2/guidance/:id/steps/:stepId/unblock`
- `POST /api/v2/guidance/:id/feedback/:feedbackId/appeal`
- `POST /api/v2/guidance/:id/pause`
- `POST /api/v2/guidance/:id/resume`
- `POST /api/v2/guidance/:id/complete`
- `POST /api/v2/guidance/:id/archive`

## 方法安装与升级

- `POST /api/v2/skill-installs/:id/upgrade-preview` — 升级前先看：来源（方法、从哪个版本到哪个版本、作者说明）、`diff.steps.changed[]` 每项带 `before`/`after`（原来和新版本的动作，v3 Q10）、每个计划里每一步的处理（`effect`；要换成新内容的步骤带 `newInstruction`）
- `POST /api/v2/skill-installs/:id/upgrade`
- `POST /api/v2/skill-installs/:id/upgrade-decline`
- `POST /api/v2/skill-installs`
- `GET /api/v2/skill-installs`
- `POST /api/v2/skill-installs/:id/remove`

## 方法工作室

- `GET /api/v2/skills`
- `POST /api/v2/skills/drafts`
- `POST /api/v2/skills/import`
- `POST /api/v2/skills/:id/structure-draft` — 按一份资料自己的结构（“第 1 步”标题、“步骤 / 流程”下的编号列表）拆出步骤草稿，不调用 AI；只填空着的栏目（续十）
- `POST /api/v2/skills/import-github` — 从公开 GitHub 仓库导入 Agent Skills 格式的技能，记下来源、提交和许可证；一个仓库有多个技能时返回 choices
- `POST /api/v2/skills/:id/upstream-permission` — 作者声明自己是原作者或已获授权（许可证不允许再分发时，发布给别人前需要）
- `GET /api/v2/integrations/github` — 是否配置了 GITHUB_PUBLISH_TOKEN（不返回令牌）
- `GET /api/v2/skills/:id`
- `DELETE /api/v2/skills/:id`
- `PATCH /api/v2/skills/:id/draft`
- `POST /api/v2/skills/:id/ai-draft`
- `POST /api/v2/skills/:id/tests`
- `POST /api/v2/skills/:id/tests/confirm`
- `POST /api/v2/skills/:id/confirm`
- `GET /api/v2/skills/:id/gate`
- `POST /api/v2/skills/:id/publish`

## 方法版本

- `GET /api/v2/skill-versions/:id`
- `POST /api/v2/skill-versions/:id/withdraw`
- `POST /api/v2/skill-versions/:id/disable`
- `GET /api/v2/skill-versions/:id/export` — Agent Skills 格式：根目录 SKILL.md、LICENSE.txt（改编的还有 NOTICE.md），其余在 references/
- `POST /api/v2/skill-versions/:id/github/preview` — 列出要写进作者自己仓库的每个文件（新建、更新、删除、没变），不写入
- `POST /api/v2/skill-versions/:id/github/publish` — 预览指纹一致且 confirm=true 时，一次提交写入；分支在预览后有了新提交则拒绝

## 方法库

- `GET /api/v2/library`

## 方法库（系统方法）

- `GET /api/v2/methods/:id`


## 分身指导（2026-11-12 续九）

- `GET /api/v2/selves` — 我的分身：功能、今天的一步、资料数、进行中的任务、方法、每日提醒
- `POST /api/v2/selves` — 新建分身（名字、功能、目的、选的资料；每份资料一条明确授权）
- `GET /api/v2/selves/legacy` — 可以带过来的旧版分身（只读旧表）
- `POST /api/v2/selves/from-legacy` — 复制一个旧版分身：名字、功能、没完成的目标、挂着的资料；不会重复，不改旧数据
- `GET /api/v2/selves/:id` — 一个分身的全部内容
- `PATCH /api/v2/selves/:id` — 改名字、功能、目的；暂停、归档、恢复；选当前任务
- `POST /api/v2/selves/:id/materials` — 给它用一份资料（明确授权）
- `DELETE /api/v2/selves/:id/materials/:materialId` — 不再给它用（撤销授权，资料留在资料库）
- `PUT /api/v2/selves/:id/reminder` — 设每日提醒（时间、IANA 时区）；提醒时查它当天的任务和步骤
- `DELETE /api/v2/selves/:id/reminder` — 关闭每日提醒

分身的任务就是它自己事项（caseId）下的行动指导计划：`POST /api/v2/guidance` 带上分身的 caseId 即可。`/api/v2/reminders` 新增可选字段 selfId。

## v3 D3–D5（2026-11-14）

教学 Skill 制作和学员：
- `GET /api/v2/skill-versions/:id/lesson` — 学员入口：用途、起点、自己的进度
- `GET /api/v2/skill-versions/:id/grants`、`POST /api/v2/skill-versions/:id/grants` — 作者给指定学员账户授权一个固定版本（可设到期）
- `POST /api/v2/skill-grants/:id/revoke` — 撤权
- `GET /api/v2/shared-skills`、`GET /api/v2/shared-skills/:id` — 学员看到别人分享给自己的版本
- `POST /api/v2/shared-skills/:id/start` — 学员开始（建只含白名单字段的副本；需要 Idempotency-Key）

个人行动指导：
- `POST /api/v2/guidance/trials` — 一句话开始一次试做（需要 Idempotency-Key）；不建事项、计划或提醒
- `GET /api/v2/guidance/trials`、`GET /api/v2/guidance/trials/:id` — 没继续的试做；保留 7 天，过期后删除
- `POST /api/v2/guidance/trials/:id/try` — 交一次（可带 Idempotency-Key）：先程序检查，接 AI 时再复核
- `POST /api/v2/guidance/trials/:id/continue` — 继续这个目标（需要 Idempotency-Key）：`{goal?,doneWhen?,title?}` 建新目标，或 `{joinPlanId}` 加到已有目标；AI 还在复核时拒绝
- `GET /api/v2/guidance/today[?minutes=3]` — 今天的一步、其它可选、在等的、暂时不能做的。v3 Q09（2026-11-15）：
  - `primary.last`：这一步本人最近交的一版（`n`、`submittedAt`、填了哪些栏目、反馈指到哪些栏目）；AI 代拟的版本不算。
  - `primary.short`（10 分钟以内）：同一步、同一个完成信号；有上一版时 `keepsVersion` 写明在哪一版上接着写，`field` 是上一版空着的栏目，没有空着的就是反馈指到的栏目。
  - `primary.resume`（2 天以上没有记录）：`{days, since, record:"unknown", note}`，没有记录的日子记为未知，不算失败，也不写任何记录。
- `GET /api/v2/guidance/:id` 里每条反馈多了 `at`（这条反馈的时间），用来看出“对第 n 版的复核在交第 m 版之后才回来”。
- `POST /api/v2/guidance/:id/plan-changes` — 预览计划修改（目标、完成标准、未开始步骤的顺序、跳过、恢复）
- `POST /api/v2/guidance/:id/plan-changes/:changeId/apply` — 确认应用（需要 Idempotency-Key）；预览后计划变了返回 VERSION_CONFLICT

联动：
- `GET /api/v2/guidance/:id/flowback` — 这个计划来自哪次探索的哪条路线、能关联的主张、已带回的回执、探索有没有更新的决策包
- `POST /api/v2/guidance/:id/steps/:stepId/to-receipt` — 把做完的一步带回探索，成为待采用的回执（需要 Idempotency-Key）；探索里采用前什么都不变

## 2026-11-15 补充

个人行动指导（G06 先看资料会改变什么）：
- `POST /api/v2/guidance/:id/material-impacts` — `{materialId, scope:"step"|"goal"}`，预览一份资料会怎样改还没开始的步骤（可带 Idempotency-Key）；接 AI 时由后台任务生成，没接时只显示范围
- `GET /api/v2/guidance/:id/material-impacts/:impactId` — 预览结果：每一步的规则、现在、改成、资料原句、原因；资料删除后不再返回原句
- `POST /api/v2/guidance/:id/material-impacts/:impactId/apply` — 应用（需要 Idempotency-Key）；计划在预览之后变了，返回 VERSION_CONFLICT
- `POST /api/v2/guidance/:id/material-impacts/:impactId/dismiss` — 忽略
- `POST /api/v2/guidance/:id/steps/:stepId/revert-material` — 回到原稿：只恢复改写改过的部分；步骤开始后或已跳过时拒绝

教学 Skill 制作：
- `PATCH /api/v2/skills/:id/draft` 接受 `If-Match: "<version>"`（也接受 `W/` 和 `*`）；条件不符返回 412 `PRECONDITION_FAILED`。不带这个头时，仍按请求体里的 `version` 判断，返回 409。
- `POST /api/v2/skills/:id/tests` 的结果多了 `diffFrom`：和上一次运行比，哪些判定或输出变了、新增或删去了哪些、几条没变。`GET /api/v2/skills/:id` 的 `tests.history` 列出之前的运行。

破局探索：
- 读取时会重新核对引用的资料。资料删除后，处境条目带 `source.gone` 且不再给原句；回执带 `materialGone`；之前的导出带 `stale`，下载时返回 STATE_CONFLICT，要重新导出。

个人行动指导（G06 范围，2026-11-15）：
- `GET /api/v2/guidance/defaults`、`PUT /api/v2/guidance/defaults`：读取或设置个人默认资料，`{version, materialIds}`，最多 5 份。新目标会带上这些资料，试做起草时也会读到。
- `POST /api/v2/guidance/trials` 可带 `materialIds`（最多 3 份），只用于这一次试做。

个人行动指导·学习位置（v3 Q05，2026-11-15）：
- `GET /api/v2/guidance/:id` 多了 `lesson`：来自教学方法的计划会带上固定版本（`versionId`、`version`、`contentHash`）、这个版本的教材文字（每份分成若干段）和 `position`（上次看到的步骤、教材、第几段、在什么设备上、时间、是否同一个版本）。版本停用、分享撤回或到期时，`materials` 为 null，`stopped` 写明原因，位置里不再给教材。
- `PUT /api/v2/guidance/:id/position`：`{stepId, materialId|null, part|null, device: phone|tablet|desktop}`，记下学员看到哪里。一个计划只存一份，后写的覆盖先写的；不改计划本身。步骤不是来自教学方法时返回 VALIDATION_FAILED；教材不在这个版本里返回 NOT_FOUND；版本已停用或分享已撤回时返回 STATE_CONFLICT。
- 表格核对的反馈条目多了 `at`：在栏目里的具体位置，例如「第 2、3 行（表中行号 27、29）」「原表第 3 行（原表行号 28）」。表格里有行号列（row、行号、# 等）时，会引用表里自己的行号。
