# Epochal / Time Portal：核验与借鉴（2026-11-26）

用户截图中的“离开马斯克、预测未来”项目是Epochal，公开产品Time Portal。确认依据是其2026-11-24官方介绍和官方SDK文档；不以新闻标题中的融资额证明产品效果。

可借鉴：原生历史时点检索；同URL的正文版本链；search/fetch/sandbox采用同一as_of；对时钟、运行环境与网络出口统一限制；用当时实时运行与后来回放比较模拟差距。适用于我们的历史人物决策节点、方案复盘、事实版本治理和前瞻预测记录，不等于已经解决用户现实目标。

官方347个预测市场问题实验的r=0.98是“回放误差与原实时误差”的相关，不是98%预测准确率或98%帮助用户破局。供应商关于档案页数与回放忠实度的说法未在本轮独立复现。

公开epochal-api及epochal-mcp Rust包标Apache-2.0（查阅版本0.1.2），可按许可证条件复用源代码；档案数据库、服务额度、模型权重、品牌与第三方正文权利不因此开放。本轮没有复制SDK源代码，独立编写了小型只读适配器；若以后复制代码，应保留原许可和必要NOTICE。没有购买服务、注册密钥、上传用户资料或实际调用供应商接口。

适配器固定HTTPS官方源站，仅search/fetch，密钥只进请求头，不打印，不跟随重定向，无实时网页回落和自动重试。示例测试注入的是本地传输夹具；它证明请求组织与错误分支，不能证明服务当前可用。HTTP成功但页面status=error时不得作为正文证据。未取得API密钥时停在待接入状态，不能把空结果伪装成检索完成。

官方来源：
- https://epochal.com/blog/introducing-time-portal
- https://epochal.com/blog/introducing-epochal
- https://docs.rs/epochal-api/0.1.2/epochal_api/
- https://docs.rs/epochal-mcp/0.1.2/epochal_mcp/
- https://docs.rs/epochal-api/0.1.2/src/epochal_api/lib.rs.html
- https://docs.rs/epochal-mcp/0.1.2/src/epochal_mcp/lib.rs.html

研究采用公开方法；不存在据此复制专有预测模型或整个档案库的声明。工具时间门控仍不能抹去模型后来训练所得知识，故本地输出明确不认证“无信息泄漏”。
