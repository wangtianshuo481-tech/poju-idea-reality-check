# 接收具体业务状态和迟到结果

## 当前操作

1. 按case/resource/action_revision/外部编号匹配事件；记录发生和接收时刻、原来源、测试标志和重复身份。宿主验证原始来源后才入真实状态。

2. 受理 承诺 商户关单 退款发起 实际到账分开；部分到账按交易ID累计，错币种或别的事项不推动结果。

3. 保留用户控制与业务观察两条状态，迟到结果可入账但不恢复动作。超时先查原动作，框架幂等不代替服务后端去重。

4. 供应商事件按实际文档适配：WHOOP v2 recovery事件ID属于sleep；Omi历史补传与实时分开且uid不是认证；Health Connect删除与过期Changes token要有限补读去重。本地通用HMAC参考不是这些供应商验签实现。

## 实际接续

按当前事项按需接 poju-resolve-service-cases。保留原目标、事实、范围、当前文件、外部对象、总预算与暂停；不另建平行总控。没有真实连接就先交可用材料或正确入口。

## 证据和范围

本轮是公开机制转化及本地参考。下列来源只支持各自实际读取范围；当前业务规则、本人资格、外部身份和实际取得需当前任务另核。组件/API、服务受理、供应商关单、用户取得、情绪体验和因果效果分开。

- EXE03 Meta Business Agent Booking and reservation agent
  https://developers.facebook.com/documentation/meta-business-agent/usage-guides/booking-and-reservation-agent
  读取 已读简介/身份L0–334及改期取消/幂等L840–949；代码示例仅参考
- EXE11 Inngest step.waitForEvent
  https://www.inngest.com/docs/durable-execution/primitives/step-waitforevent
  读取 完整读取官方196行核心reference
- EXE12 Trigger.dev Wait for token
  https://trigger.dev/docs/wait-for-token
  读取 读取官方L142–286、L348–371；文档2026-11-25更新
- EXE23 Findhelp Analytic Definitions
  https://go.findhelp.com/findhelp/analytic-definitions
  读取 完整读取官方59行定义页
- LIFE025 Rocket Money Cancel a subscription using cancellation assistant
  https://help.rocketmoney.com/en/articles/934402-how-do-i-cancel-a-subscription-on-rocket-money
  读取 官方帮助2026-10-05更新，L19–95；未发请求或支付
- COM17 Omi Integration apps source documentation
  https://github.com/BasedHardware/omi/blob/main/docs/doc/developer/apps/Integrations.mdx
  读取 重点正文L178–481；未声称全文624源码行均读完
- COM19 WHOOP Webhooks
  https://developer.whoop.com/docs/developing/webhooks/
  读取 正文L43–206；文档仍保留legacy示例，采用顶部移除说明与v2段
- COM22 Android Health Connect Synchronize data
  https://developer.android.com/health-and-fitness/health-connect/sync-data?hl=en
  读取 正文L56–176与L241–255；后台授权信息另由官方检索定位

## 相关具体任务

- SOC-S02 公开机会页变化后再唤醒分析 输入 获准公开页面和上次版本 产物 只报告真实变更与当前适用条件
- SOC-S06 旧记忆纠错传播到接下来任务 输入 本人纠正和原始来源 产物 当前事实版本及受影响任务清单
- SOC-S12 语音交代在多入口形成同一个待办 输入 已核本人身份的语音与关联事项 产物 同一任务ID及原始语音出处
- LC010 机构服务目录到实际转介结果 输入 获准披露字段、服务地区、联系入口 产物 有限披露的转介事项与跟进点
- LC011 日本行政申请的临时编号到正式控件 输入 地方政府、手续、必要身份和当前申报包 产物 临时/正式受理编号及控えZIP状态表
- LC012 e-Gov形式检查与错误补正 输入 手续ID、发送号、当前文件和授权 产物 形式检查结果、到达编号与补正任务
- LC020 按预算增量同步日常交易 输入 当前plan、已授权流水、固定账单和游标 产物 变化交易清单与更新后的预算快照
- LC022 共享账单的垫付与应承担份额 输入 总额币种、成员确认的paid/owed份额 产物 原创份额草案与待结算差额表
- LC023 取消订阅直到确认与下一账单 输入 计费平台、续费日、账单来源和取消指令 产物 渠道正确的取消任务、确认与账单复看点
- EXSC01 只改行程中的一段并保留已接受差价 输入 ['本人订单引用', '实际leg_id', '新日期', '差价确认'] 产物 版本化改期方案、当前报价与变更回执
- EXSC02 租用设备变更与损坏争议分流 输入 ['租约ID', '现日期', '延时时段', '争议事实'] 产物 可办理延期与需人工争议分开的服务包
- EXSC06 取消订阅后继续追实际停止收费 输入 ['账户/订阅引用', '当前账期', '明确取消范围'] 产物 取消记录、终止日期与后续收费核对
- EXSC09 通话中查实时可用时段并明确承诺 输入 ['用户时间窗', '时区', '服务地点', '提供商能力'] 产物 候选时段与业务预约确认
- EXSC13 无API门户下载账单后形成可用材料 输入 ['本人portal入口', '日期范围', '发票要求', '当前账户'] 产物 实际下载账单、文件校验与来源索引
- CX-COM12 实际行动自动观测但保留手动更正 输入 Health类型、source id、测量时间、目标周期 产物 有出处的习惯完成状态
- CX-COM16 历史补传不伪装实时介入 输入 live/historical标志、会话时间、片段身份、当前授权 产物 待核历史事项而非即时命令
- CX-COM18 睡眠修订/删除导致派生建议重算 输入 经校验v2事件、trace_id、资源UUID、已获准API 产物 同一夜记录和容量建议的新版本
