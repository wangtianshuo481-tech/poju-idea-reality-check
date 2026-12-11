# 同一事项在手机 桌面和手表接续

## 当前操作

1. 保留同一task_id/action_id、事项版本、当前产物和目标设备；旧通知不得覆盖用户在另一端的修改。

2. 稍后 暂停和打开分别处理，离线操作同步后先核当前状态；手机与手表的动作执行端可能不同，不能默认在某端发送。

3. 历史补传用实际发生时间与接收时间分开，不据补传的旧片段实时打扰；设备只是可选入口。

## 实际接续

按当前事项按需接 poju-coordinate-daily-capacity、poju-run-receipt-workflows。保留原目标、事实、范围、当前文件、外部对象、总预算与暂停；不另建平行总控。没有真实连接就先交可用材料或正确入口。

## 证据和范围

本轮是公开机制转化及本地参考。下列来源只支持各自实际读取范围；当前业务规则、本人资格、外部身份和实际取得需当前任务另核。组件/API、服务受理、供应商关单、用户取得、情绪体验和因果效果分开。

- ROOT07 WorkBuddy Enterprise 2026年11月插件与跨端任务更新
  https://cloud.tencent.com/document/product/1831/134324
  读取 打开并find，重点L135–295；未实测其多端产品
- COM16 Omi Conversations, Memories and chats
  https://help.omi.me/en/articles/13153612-conversations-memories-and-chats
  读取 完整正文L18–93
- COM17 Omi Integration apps source documentation
  https://github.com/BasedHardware/omi/blob/main/docs/doc/developer/apps/Integrations.mdx
  读取 重点正文L178–481；未声称全文624源码行均读完
- COM21 Apple watchOS Adding actions to notifications
  https://developer.apple.com/documentation/watchos-apps/adding-actions-to-notifications-on-watchos
  读取 完整官方Markdown正文L11–122

## 相关具体任务

- LC017 共享家庭清单的实时修改与责任边界 输入 可共享成员、清单与当前事件 产物 统一可编辑清单及明确事件责任
- CX-COM15 口述事项在手机与电脑间保留出处 输入 会话id、原话、事件时间、事项版本、后续设备 产物 回到电脑后可编辑的同一事项草稿
- CX-COM19 手表一按稍后后所有端停止旧催促 输入 task id、revision、action id、目标设备、本人时区 产物 一次可核的延后与新复看点
- CX-COM20 Android同步令牌失效后有限重读去重 输入 最后读取时间、稳定record id、按类型权限 产物 去重后的恢复状态
