# 统一工作台：启动、结构与运维（2026-11-12）

一个网站、一个账户、三项能力：**探索方向**、**行动指导**、**方法工作室**，加上**方法库**和**我的工作台**。三项能力可以单独进入，也可以接着用：探索出的路线可以转成行动；行动中遇到新约束可以发起一次有边界的重新探索；方法工作室发布的版本可以装进行动指导。

开发前的现状和架构决定见 [00-现状清单.md](00-现状清单.md)。完成情况和测试结果见 [01-完成表.md](01-完成表.md)。

## 启动

日常使用（只给所有者用，监听 127.0.0.1:5180）：双击项目根目录的 `启动破局AI.cmd`，或运行：

```text
cd source
node scripts/start-app.mjs
```

它会：
1. 给数据目录（`%USERPROFILE%\.possible-selves\app-data`）补上还没执行的迁移，其中包括 `0023_unified_workspace.sql`；
2. 启动网站；
3. 网站启动后，再启动后台任务计时器 `scripts/job-ticker.mjs`；
4. 关闭窗口时两者一起停止。

**后台任务只在这个窗口开着时运行。** 网页关掉，任务照样继续；窗口一关，任务就暂停，下次启动后从上次的检查点接着做。

开发用的 5173（`pnpm dev`）需要自己另开计时器：

```text
node scripts/job-ticker.mjs --port 5173
```

模型密钥只放在 `%USERPROFILE%\.possible-selves\dev-secrets.env`，见 `.env.example`。没有密钥时，页面如实显示“AI 尚未连接”，不会用假结果代替。

## 结构

- **界面**：`components/unified/`。
  - `u-shell.tsx`：工作台和账户设置。
  - `u-explore.tsx`、`u-guide.tsx`、`u-studio.tsx`、`u-library.tsx`：各模块页面。
  - `u-api.ts`：请求封装。
  - 外壳 `components/poju/poju-app.tsx` 提供导航：我的工作台、探索方向、行动指导、方法工作室、方法库。旧功能放在「更多（旧版功能）」，数据原样保留。
- **接口**：`/api/v2/*`，由 `lib/server/unified/api.ts` 分发。
  - 调用路径：`worker/index.ts` 先过仅所有者访问检查，然后 `app/api/[[...path]]/route.ts` 再查身份头和同源，最后进入 `handleUnified`。
  - 每个回答都是 `{data, error, request_id}`。`error` 带错误代码、说明，以及用户下一步可以做什么（见 `lib/unified/errors.ts`）。
  - 会启动长任务的写操作必须带 `Idempotency-Key`：同一个键加同样的内容，返回第一次的结果；同一个键配上不同的内容，会被拒绝。
- **数据**：迁移 `drizzle/0023_unified_workspace.sql` 新增以下表，不改动已有的表：
  - `u_records`：所有业务记录，每条有自己的版本号；
  - `u_blobs`：原文件，按 1 MB 分段；
  - `u_ops`：幂等记录；
  - `u_jobs` 和 `u_job_attempts`：任务队列和每次处理的记录；
  - `u_ledger`：费用台账；
  - `u_settings`、`u_events`、`u_deliveries`、`u_audit`。

  每一行都带 owner，所有查询都经过按 owner 过滤的共用函数（`lib/server/unified/db.ts`）。SQLite 没有行级安全策略：这层过滤是访问检查之后的第二道防线，并有跨账户测试覆盖。
- **领域代码**：`lib/server/unified/` 下，一个领域一个文件：
  - `cases.ts`：事项、关于我、授权、资料；
  - `explore.ts`：探索；
  - `guide.ts`、`reminders.ts`：指导和提醒；
  - `skills.ts`：方法；
  - `account.ts`：工作台、设置、导出删除、示例空间；
  - `jobs.ts`：队列；
  - `budget.ts`：费用；
  - `providers.ts`：模型、检索、通知接口。

  纯规则在 `lib/unified/`：
  - `methods.ts`：12 项核心方法的契约和程序校验；
  - `skill-schema.ts`：guidance.json；
  - `skill-runtime.ts`：声明式运行和沙盒测试；
  - `explore-logic.ts`：硬约束和排序；
  - `budget-logic.ts`；
  - `reminder-rules.ts`：时区和夏令时；
  - `url-guard.ts`：网址访问限制；
  - `safe-zip.ts`。

## 后台任务

- **启动方式**：网页请求只建任务，立即返回任务编号。真正干活的是 worker 的 `scheduled` 处理器。
  - 本机由计时器每 2 秒触发一次；它访问的是开发服务器的本机触发地址 `/cdn-cgi/handler/scheduled`，不是网页接口。
  - 正式平台由定时触发（cron，`vite.config.ts` 里配置为每分钟一次）启动。**平台是否执行 cron 尚未核实。**
- **租约**：领取任务是一条原子更新，同一个任务不会被两个 worker 同时领到。
  - 每段处理前后都会续租。
  - worker 崩溃时，租约过期（120 秒）后由别的 worker 接手，从检查点继续。
- **失败与重试**：
  - 限流、超时等可以恢复的失败，按指数退避最多重试 3 次。
  - 鉴权、权限、格式不合规和预算问题不重试。
- **结果未知的模型调用**（超时、断线）：不会自动重发，按最大可能费用计入台账，并在结果里注明。
- **取消**：停止新的工作，已经发出的调用照常结算。

## 费用

- **价格表**：不内置任何价格。所有者在「账户设置 → 用量与预算」里按供应商价格页填写，每条价格附上来源和核对日期。
- **金额上限**：分“单次任务上限”和“每月上限”。缺少价格或缺少上限时，付费调用一律拒绝。
- **每次调用前**：先在同一条数据库语句里预留“最大可能费用”。几个 worker 同时派发时，不会因为读到同一个剩余额度而一起超支。
- **调用后**：按实际 token 结算。结果未知的调用保持预留，因为它可能已经计费。
- **单位分开**：金额（以百万分之一货币单位记）、token、检索次数、运行时长分别记录。
- **估算**：只给一个范围，不是报价。

## 备份与恢复

- **导出**：「账户设置 → 导出与删除 → 下载导出文件」。
  - 内容是统一工作台里属于你的全部记录、费用台账和处理记录（JSON）。
  - 原文件不内嵌，在资料页逐个下载。
- **整库备份**：用你自己的方式复制数据目录 `%USERPROFILE%\.possible-selves\app-data`。复制前先关掉启动窗口，避免复制到写了一半的数据库。
- **恢复**：关掉窗口后，把复制的数据目录放回原处，再启动。
  - **从导出文件恢复**：「账户设置 → 导出与删除 → 从导出文件恢复」，先预览再确认，只能恢复到空的工作台（先导出、再删除、再恢复），示例空间不能用；编号、版本、时间和关联保持不变，资料只回来文字和切片（原文件不在导出文件里，需要重新上传），没有完成的探索标为失败、提醒恢复为暂停、站内提醒标为已读，费用台账和处理记录不导入；写入失败时整次撤回。测试：`scripts/b34/account-import-test.mjs`。
  - 旧版功能自己的备份（`/api/export`、`/api/import`）不包含统一工作台的数据。
- **回滚新表**：先导出，再执行 `db/rollback/0023_unified_workspace.down.sql`。它只删除统一工作台的表，已有的表和数据不动；测试见 `scripts/b34/migration-test.mjs`。

## 删除

「账户设置 → 导出与删除」：先看清单，再输入确认语。

- **会删除**：统一工作台里的事项、资料（包括原文件、切片和授权）、探索、行动、方法、提醒、处理记录。正在运行的任务会停下。
- **会保留**：已经发生的费用记录（只有金额、token 数和时间，没有内容），以及一条“已删除”的审计记录。
- **不在范围内**：旧版功能的数据。

## 测试

```text
node scripts/b34/unified-logic-test.mjs        纯规则：12 项方法、硬约束、预算、时区、网址限制、ZIP
node scripts/b34/unified-foundation-test.mjs   底座：跨账户、幂等、上传解析下载删除、预算并发、任务租约
node scripts/b34/unified-route-test.mjs        经过真实 HTTP 路由
node scripts/b34/migration-test.mjs            迁移与回滚
node scripts/b18/access-policy-test.mjs        仅所有者访问（含 /api/v2）
```

各模块的测试见 `01-完成表.md`。所有测试都用合成的模型回答，不调用真实模型，不联网。
