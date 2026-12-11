# 让两类能力实际接入同一工作流

版本：2026-11-29.emotion-habits-v1。

1. 将新方法登记进目录、按需加载、交接与恢复；显式意图支持 emotional_support、micro_action、micro_habit，listen 可以只加载情绪支持。自然语言分类仍由真实宿主提供。
2. 采用 emotion-habit-contract.md 的可选payload扩展。保持原envelope、身份、可写记录、预算和版本检查兼容，旧方法不必填新字段。
3. 情绪支持可独立完成当前工作；有实际下一依赖才路由，不自动追加学习或打卡。三个角色共用行为/机会/效果ID。

共用情绪支持与习惯的业务扩展时，使用原envelope和宿主可信版本；新字段为可选，不直接取得事实、长期记忆、自动化或外部执行写入权。当前请求已满足即可结束。

完整业务合同见 [情绪与习惯交接](emotion-habit-contract.md)。
