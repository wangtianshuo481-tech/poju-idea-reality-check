# 服务办理的状态与接续合同

## 目录
- 本地能力与运行
- 输入个案
- 事件与来源
- 五类结果
- 暂停、人工与乱序
- 材料和主产品接入

## 本地能力与运行

本包只运行标准库Python，生成可编辑材料并归并宿主提供的观察。它不联网、不发信、不拨号、不提交、不退款、不核账户归属，也不实施任何供应商签名验证。`host_verified:true`只是宿主输入的断言，不是认证凭据或外部事实证明。

```bash
python scripts/service_cases.py create --input case.json --output case-state-1.json
python scripts/service_cases.py ingest --state case-state-1.json --input events.json --as-of 2026-11-30T12:00:00Z --output case-state-2.json
python scripts/service_cases.py packet --state case-state-2.json --output materials.md
```

所有输出使用新路径；已有文件会拒绝覆盖。`packet`输出`.md`为完整可编辑材料，其他后缀输出JSON（材料、沟通稿、交接摘要与当前状态）。Python调用：`create_case(raw)`、`ingest(state, events, as_of)`、`material_packet(state)`。旧state须由可信宿主存储保留，本程序没有防篡改存储或生产服务鉴权。

## 输入个案

`case_id`、`merchant_id`、`merchant_name`、`resource_id`、`goal_summary`为当前事项、服务方、订单/预约/申请标识和本人诉求。`action_revision`为当前具体动作的正整数版本。`as_of`及可选`deadline`必须带时区。一个动作版本内不暗改资源、目标或服务方；换动作由宿主明确建立新版本，不能让旧回执推进新动作。

`goal:{kind,expected}`显式选择下表目标。缺少结果核对字段时仍生成现有材料，状态显示具体缺项，不因此阻断准备工作。资格/退款政策/申诉权利由当前官方规则与真实交易另核，本地截止提示不是法律结论。

`facts:[{text,confirmed}]`只把`confirmed:true`事实写入沟通稿；未确认项单列待核。`evidence:[{id,description}]`是已存在材料清单，不宣称已上传或对方已收到。可选`acceptable_alternative`保存本人可接受的替代。可选`external_case_id`保存已经取得的外部受理号。

`host_auto_reply_authorized`是宿主当前范围内的明确布尔值，默认false。输出的`automatic_reply_allowed_by_local_policy`只是必要的本地条件检查；即使为true仍须宿主确认实际账户、渠道、工具和授权，不授予执行权限。

## 事件与来源

`events.json`是`{"events":[...]}`或事件数组。每条包含：

| 字段 | 含义 |
|---|---|
| event_id | 来源内稳定事件ID，重传不另造ID |
| case_id / merchant_id / resource_id / action_revision | 必须精确匹配当前事项和动作 |
| type | 下列事件类型 |
| source | merchant_api、merchant_message、bank_record、user_observation、host_tool或host_control |
| occurred_at / received_at | 真实发生时刻和接收时刻；均带时区，发生≤接收≤as_of |
| evidence_ref | 宿主已核的原始证据引用，不是模型虚构链接 |
| host_verified | 宿主先核来源后设true；程序自身不核供应商真实性 |
| is_test | 必须显式布尔；true事件进入独立测试区，不推进真实业务状态 |
| external_case_id | 已受理后的服务回执须绑定正确受理号 |
| data | 该观察的实际字段，见结果表 |

事件类型：`request_sent`、`case_accepted`、`promise_recorded`、`merchant_closed`、`request_timeout`、`request_declined`、`handoff_requested`、`handoff_confirmed`、`handoff_released`、`refund_processed`、下表结果事件，以及`user_pause`、`user_stop`、`user_resume`。

`case_accepted`需要真实服务来源和外部受理号；不同受理号冲突先对账，不静默换案。已知外部号后，后续实质回执须带该号。用户控制和受理前的发送/超时观察可没有外部号。

## 五类结果

| goal.kind | expected与实际结果要求 | 不构成完成 |
|---|---|---|
| refund | expected.amount_minor正整数、currency；`refund_received`由bank_record或本人实际到账观察提供amount_minor、currency、transaction_id | 商户说已退、批准或processed；金额/币种不匹配 |
| cancel | `cancellation_confirmed`提供effective_at；默认terminate_service要求已生效；若明确stop_renewal则要renewal_disabled:true；可选effective_before。可依据宿主已核的服务方确认邮件，保留merchant_message来源 | 仅发取消请求、未来终止承诺，或尚未确认停续费 |
| reschedule | expected.start_at带时区；`appointment_changed`的appointment_id须等于resource_id，start_at须同一时刻。可依据宿主已核的服务方确认邮件，保留merchant_message来源 | 提出时段、改了别的预约、预约变更不等已到场 |
| receive | expected.document_type；`document_received`需同类型、document_id与实际content_ref，由宿主取得或本人观察提供 | 申请受理、说会寄出、没有实际文件内容 |
| service_result | expected.result_code；`service_result_observed`提供匹配result_code与result_ref，由宿主或本人实际观察提供 | 仅开单、转介、到店、排期或供应商关单 |

退款以交易ID去重，支持不同交易的部分到账累计；同交易金额冲突拒绝。完成只表示**当前明确目标**的匹配凭据已出现，不外推满意度、用户长期获益或其他人生目标。

真实服务确认可以来自已核实的服务方邮件，不要求把邮件改标API或要求用户重复提供同一确认。宿主核对发送方、邮件原文与当前事项后，只有明确已确认的取消/改期才映射为上述结果事件；“已收到请求”“将安排”“拟改期”保持promise_recorded或受理状态。事件仍须host_verified:true、正确事项/商户/资源/动作版本；已有外部编号时必须绑定该编号，时刻必须匹配。这不把商户退款邮件当银行到账，也不把“会转人工”邮件当线程已转交。

## 暂停、人工与乱序

业务事件与本人控制分开。用户控制只从host_control接收；同时间冲突按停止/暂停优先。迟到回执仍可观察，但不恢复用户控制。按发生时间重算，旧超时不覆盖后来的受理；事件ID不是时间顺序。

`handoff_requested`只是请求，不声称已经接管；其间停自动答复。`handoff_confirmed`和`handoff_released`需merchant_api或host_tool的实际线程控制回执及`data.transfer_ref`。文字消息“会转人工”不能充当线程转交。已确认人工接管后停止自动回复；同时间的转入/转出冲突保留人工并暂停自动回复，等待对账。

API超时保留`needs_reconciliation:true`，先查询原动作/受理号，再决定是否重试，不由本包自动重发。真实取得的结果会消除该动作的超时不明。服务方承诺或关单只更新观察阶段，不改变完成判断。

同一来源与事件ID重传只去重，接收时间可变化；同ID实质内容变化拒绝。输入事件在副本中处理，任何冲突都不会返回部分成功状态；CLI发生错误时不写结果文件。

## 材料和主产品接入

生成材料含已确认事实、证据清单、诉求、当前状态、具体待核项、沟通稿和人工交接摘要。交接保留原事项、资源、动作版本、外部受理号及用户控制；不生成不存在的附件、政策、号码或服务结果。

实际执行复用原宿主的范围版本、预算、当前工具与回执验证；本地字段不代替它们。把“材料已准备”“已发送”“已受理”“已承诺”“已实际取得”分别呈现。保持用户只想要一份稿件即可取得稿件的轻量路径。
