# 工程合同与可复用模板

此文件是开发所需的字段与行为约定，不是运行时、数据库或可直接上线的Agent。字段在实际工程中按同等约束实现，不预设编程语言或供应商。

## 1. 当前范围记录

下列是历史prepare阶段的合成范围示例，数字及app状态不是当前产品事实。每次按用户当轮实际授权选择prepare / implement / verify / release；当前已授权的合理实施不被旧示例阻挡，研究审查也不自行升级为部署。

```json
{"project":"independent-fenshen","mode":"prepare","business_methods":64,"engineering_entry":1,"engineering_modules":18,"framework":"undecided","provider":"undecided","app_implemented":false,"live_validation":"not_run"}
```

选型、密钥、域名、服务器和生产数据不是本轮备齐Skill的先决条件。

## 2. 受控上下文

| 字段 | 约束 |
|---|---|
| account_id | 由已认证服务端身份取得，客户端/模型不能自报 |
| avatar_id / case_id / thread_id | 稳定对象身份，每次读取、写入、导出均核授权 |
| scope_revision | 当前授权修订，撤回或共享范围变化即失效旧缓存/批准 |
| case_revision | 当前事项修订，用条件更新保护用户编辑 |
| source_refs | 来源ID、版本、页码/段落/时间戳、阅读状态 |
| purpose / allowed_tools / budget_id | 本次用途、已准工具和统一预算，不由方法扩权 |

## 3. 运行与流事件

```json
{"run_id":"run-synthetic-1","turn_id":"turn-synthetic-1","seq":12,"state":"finalizing","text_visible":true,"history_saved":false,"pending_approvals":0,"tool_cleanup":"pending","terminal":false}
```

应用终态必须与实际SDK、存储、待决定事项和必要工具清理回执一致；具体SDK的complete不自动等于整个应用完成。终态不得从最后一个token推断。
重连按run_id和已确认seq去重恢复；超时和断线保留清晰状态，不能创建重复用户轮次。

## 4. 动作、批准与未知结果

| 字段 | 要求 |
|---|---|
| operation_id / idempotency_key | 同一个逻辑动作跨重试稳定；遵循目的端保留期限 |
| tool / target / args_digest | 与授权预览绑定，参数变化则旧决定无效 |
| actor / scope_revision / expires_at | 服务端核对实际身份、当前范围与有效性 |
| state / destination_receipt | unattempted / running / waiting_approval / succeeded / failed / cancelled / unknown |
| checkpoint_revision / consumed_at | 原子领取与比较，防止双恢复或重复批准 |

已有具体授权就继续。确需批准时形成可审的具体预览；客户端只提交决定ID与决定值，服务端取回受控快照，不接收替换的工具参数或任意序列化状态。
批准不保证恰好一次执行。目的端不支持有效幂等时，只有权威对账确认旧尝试没有执行且不可能晚执行，才可重试；普通查无结果不够。不能排除则保留unknown，不自动重放。

## 5. 记忆、来源与成果

```json
{"memory_id":"mem-synthetic-1","revision":3,"subject":"user-synthetic-A","kind":"preference","value":"先保留当前收入","status":"confirmed","source_refs":["message-synthetic-4"],"scope_revision":2,"supersedes":2}
```

来源→片段→摘要/向量/索引/缓存/快照/导出建立依赖。纠错采用新修订，遗忘抑制从旧聊天重新提取；来源撤回过滤所有派生路径。备份按实际保留和恢复制度说明。
产物用artifact_id和不可变revision，聊天卡片与成果入口共享引用；模型晚到输出不能覆盖用户修改。建议、草稿、执行回执和现实结果分别记录。

## 6. 成本与可观察事件

| 字段 | 要求 |
|---|---|
| trace_id / run_id / operation_id | 连接模型、检索、工具、保存与结果，不记录隐藏思维链 |
| price_version / currency / max_units | 当前核实的价格与额度，未知不填0 |
| reserved / actual / settlement_state | 调用前原子预留；调用后结算；不明结果保留待对账 |
| latency_first / latency_total / status | 反映实际结果，不编造性能 |
| retention / redaction | 普通日志脱敏，敏感原文按需要在受控范围另存 |

## 7. 开发切片与验收卡

```text
当前完整用户行为：
输入与固定初始状态：
期望可观察结果：
接口/状态/权限：
模型与工具使用上限：
正常用例：
失败与恢复用例：
需保留的人为编辑与来源：
验证环境/版本/原始证据：
状态：prepared / inspected / executed_pass / executed_fail / not_run
尚未验证：
```

mode为prepare时只交准备好的卡片及材料检查结果；其它模式按当前授权与实际回执报告。没有真实执行或部署证据时，不填executed_pass或上线成功。
