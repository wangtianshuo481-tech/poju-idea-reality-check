# Stripe TEST 通知转发器

当前交付是实现代码与隔离测试，未创建或部署外部端点、未配置商户或凭据。本站保持原有私密访问范围。正式收款、Connect、作者结算到账没有完成。

## 接入结构

Stripe 的 TEST webhook → 独立的公开 HTTPS 转发器 → 私密 Site 的 `/api/payments/stripe-test-webhook`。转发器仅接受 POST，按原始请求字节验签，只接收 `livemode:false`；本站独立再次验签。其它业务接口仍需原有访客身份及来源检查。

独立转发是因为 Stripe 无法以访客身份登录私密 Site。不要把整个 Site 改成公开来接通知。此目录的代码不会自行创建公开服务或获取服务凭据。

## 运行配置

| 位置 | 变量 | 用途 |
|---|---|---|
| 转发器 | `ISLAND_ORIGIN` | 已批准的本站 HTTPS origin，不含路径、用户信息或查询参数 |
| 转发器 | `ISLAND_SERVICE_TOKEN` | 已有的、获授权用于该 Site 的服务访问凭据；在部署服务的 secret 管理中配置 |
| 转发器和 Site | `STRIPE_TEST_WEBHOOK_SECRET` | 同一个 TEST webhook 端点签名 secret，用于原始字节验签 |
| Site | `STRIPE_TEST_SECRET_KEY` | 同一 Stripe 测试账户的测试密钥；用于读取 Checkout/付款/退款的权威当前状态 |

没有在本轮申请或读取以上秘密值。请使用各服务的设置界面配置，不要粘贴到聊天、源码、日志或报告。编译时须打包本目录 `worker.ts` 与其引用的 `lib/server/webhook-signature.ts`、`lib/server/store.ts` 依赖；不是直接上传一个未打包的 TypeScript 文件。

## 通知与履约规则

订阅 Checkout 完成、异步付款成功/失败、过期，以及退款创建/更新/失败、charge.refunded；不依赖事件到达顺序。签名只用于确认消息和定位候选订单，发权或撤权仍必须重新读取权威付款对象，核对订单、金额、币种、内容版本和全额退款状态。部分退款依现有合同不自动等同全额撤权。

事件 ID、payload 指纹、事件类型、最初接收时间不可修改或删除。处理状态和失败码可更新。并发/重试按持久事件 claim 和原有订单权益唯一身份去重；未完成状态不返回假成功。日志不保存原始通知正文、客户资料、密钥或完整请求头。

转发器原样传输 body/signature，禁止跟随重定向；10 秒内未取得 JSON `{received:true,mode:'test'}` 就返回 503，让 Stripe 重投。登录 HTML、错误页面、仅 HTTP 200 均不算收到。本站 processing claim 超过 2 分钟后可由原事件重投继续核对；不生成第二份订单或权益。转发器不提前 ACK，也没有宣称已接入持久队列。外部时延、平台超时和队列需求须实测后决定。

## 真正接通后的验收

1. 在独立 HTTPS 服务部署转发器，配置相同 TEST 端点 secret、已有 Site 服务凭据与测试付款密钥，保留原 Site 的 owner-only 范围。
2. 先验证无签名、过期签名和 LIVE 消息无法通过；对实际 TEST Checkout 关闭买家页面，确认通知直接履约。
3. 从 Stripe 控制台重复发送、改变先后顺序；确认同一订单仍只有原权益。付款创建后本地保存丢回执，再由通知恢复核对。
4. 全额退款先于付款成功通知到达，再发送迟到的成功通知，确认权益持续撤销；验证部分退款的实际政策和 UI 一致。
5. 让转发链路超时、返回登录页面或保存回执丢失，再恢复并重投；确认没有假 ACK、重复发权或泄露凭据。
6. 留存脱敏的实际 Stripe 事件、订单/权益一致性和处理耗时证据，另验真实商户、Connect、可结算金额、转账及作者到账。TEST 通过不能代替正式收款与结算验收。

当前付款状态手动核对仍保留；通知未实际配置前，产品 readiness 继续显示实际 webhook、自动履约、正式付款与结算未完成。

参考：Stripe 官方 [Webhooks 文档](https://docs.stripe.com/webhooks)。其原始 body 验签、重投、事件重复/乱序及公开 HTTPS 要求是接入依据；本项目的通过范围以本仓库 B12 证据为准。
