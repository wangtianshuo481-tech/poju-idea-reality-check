# 跨设备接口与场景

输入由宿主整理：surface=watch/phone/web；intent=capture/prepare/progress/details/external_action/pause/resume；connected、context_current、transcript_confirmed、phone_handoff_available为真正布尔；capabilities含durable_host/notification_adapter/voice_capture布尔。意图来自宿主，脚本不是识别器或语义理解。
普通明确记录直接处理草稿。转写未确认且会影响对象/金额/日期/否定时，回读关键片段；已授权且无歧义的操作不重复请求授权，执行仍核当前版本与工具范围。

场景：
- “稿子留到手机继续”：保留同一稿，离线待同步，不说对方已收到。
- “先别发给李老师”：按否定暂停，不归类成发送。
- 手机和手表收到同一回复：同一事件，最多一次获准主动消息。
- 通知接口超时：unknown，先查原回执。
- 撤回后产稿：保留迟到草稿，不能重开提醒。
- 开会时本人主动提问：安静时段不阻碍直接回应。

合成输入：
```json
{"surface":"watch","intent":"details","connected":true,"context_current":true,"transcript_confirmed":true,"phone_handoff_available":true,"capabilities":{"durable_host":true,"notification_adapter":false,"voice_capture":false}}
```
输出为交互提议，planned_handoff不证明任何设备被打开。锁屏预览默认少披露，敏感详情放到获准详情页。宿主真实工具、版本、来源、权限和回执才决定发生了什么。
