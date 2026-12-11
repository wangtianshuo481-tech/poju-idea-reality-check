# 选择契约与反例

最少输入：target_population、sampling_frame、selection_method、selection_rationale、cases。case含case_id、person_id、source_family_ids、split（development/evaluation/context）、outcome（success/partial/failure/withdrawn/ongoing/unknown）、prior_exposure。

没有明确来源家族时保留未决，不能把每个域名当独立家族。相同人物或已知来源家族跨development与evaluation记泄漏；context材料若曾用于改方法，同样应记开发暴露，不藏在旁路。完全同一案例重复ID或不同ID复制同一person/episode须查重。

selection_method允许purposive/random/stratified/complete_frame/unknown。random或stratified需sampling_receipt说明真正程序、框架与冻结时间；未有实际回执不宣称已执行随机选择。即使有，也不证明总体覆盖或模型未接触历史资料。

## 反例

- 名人库有一万个成功故事：可做目的性材料研究，不能推出普通人成功率。
- 同人两个阶段分到开发与评估：不是两位独立用户，记录聚类泄漏。
- 自传被五站转载：保留一个原始家族，不当五源独立。
- 无后续帖子：结果unknown，不自动failure。
- 追加公开失败者：增加可见差异，不自动消除幸存/叙述选择。
- 人口、地区、时代分布齐全：仍需核对是否与当前问题有关，不能靠标签数量证明代表性。

## 方法来源与实际核读

- Seawright与Gerring（2008）Case Selection Techniques in Case Study Research，https://study.sagepub.com/sites/default/files/jason%20seawright%2008.pdf ：本轮读摘要、导论、方法范围及选择类型表（PDF前5页相关段），未复算示例。其方法有特定推论与资料前提，不证明本人生库可推广。
- Gebru等Datasheets for Datasets，https://arxiv.org/html/1803.09010v8 ：本轮读摘要、动机及组成/采集/用途问题方向，作为材料说明框架；没有验证本产品。

本文流程、字段、原型与反例为本项目原创整合，不复制论文整套内容，不宣称发明既有抽样理论。
