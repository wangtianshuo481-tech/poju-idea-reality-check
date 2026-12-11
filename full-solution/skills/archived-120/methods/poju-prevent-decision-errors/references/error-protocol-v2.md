# 有边界的承担、事前防错与出错后控制

## 分开五类记录

1. 不确定性：结果仍可能不同，不能仅因存在风险判错误。
2. 不可接受暴露：突破本人明确底线、相关权限或不能补偿的必要条件；限制对应承诺，保留独立可做的准备。
3. 可预防错误：根据当时已知或合理可核信息，发生漏核、错对象/版本/单位、重复承诺等；列具体证据及防护。
4. 规则失配：原来合理的规则在新目标、环境、证据或资源下不再成立；修订规则而非要求更机械遵守。
5. 结果与代价：成功、未成、混合、未知、近失误及实际损失分别记录；它们不自动决定前四项。

零错误只能作为减少可预防失误的追求，不能承诺消灭所有判断与执行错误。防错还包括早发现、限制暴露、纠正和恢复；恢复能力不足的动作须先处理实际条件。不能用事后赚钱为越界背书，也不能用一次失败证明当时不该尝试。

## 与上行机会共同判断

比较行动、分阶段尝试、等待、寻求支持和退出各自的机会及代价。核可能损失是否触底、是否有共用资源/单点依赖、负担落到谁身上、能否及时观察和停止、能否恢复及有哪些更合适替代。涉及身份、健康、他人权益等不能以较高预期收益抵销。资金或时间边界由本人实际条件确定，不设统一止损比例，不填虚构概率。

关键风险匹配实际控制：核对象/单位/期限/权限；必要的独立复核；去重和范围上限；按阶段释放投入；监测触发；停止新增暴露；事故处理与恢复。对照Knight和LTCM材料时，只借鉴已核出的流程与总体暴露问题，不把个体人生当交易系统，也不复制“收益足够就可承担任何风险”。

## 检查器

`check_commitment_budget.py`接收原预算协议，计算声明资源与同时承诺；结果只涉及已输入算术。统一真实资源ID，先核同一钱包/同一时间被多ID重复声明、重叠窗口及未登记尾部义务，检查器不会自行发现它们。互斥候选分别比较；采用后才进入可信宿主预留，不能凭结果擅自承诺。

`check_decision_record.py`从标准输入读取JSON。operation为prepare、precommit或review；输入decision_id、goal_status（confirmed/provisional/undecided）、conditions、branches及review_trigger。conditions每项有id、kind（necessary/preference）、state（met/not_met/unknown/not_applicable）、evidence_refs；不适用须写reason。budget_status使用原预算结果或unresolved/not_assessed；not_applicable须说明原因。

prepare仍可交有边界草稿，不把未知变成已满足。precommit只核声明的必要条件、预算和分支，明确不满足时hold_specific_commitment；缺关键核查时needs_decisive_checks；字段均齐也只为declared_checks_recorded_not_permission，不给现实安全或执行许可。

review增加outcome（favorable/adverse/mixed/unknown）、process_observation（material_error_observed/no_material_error_observed_in_scope/not_assessed）及process_evidence_refs。没有依据的过程判断退回未评估；已声明必要条件违反与无误判断冲突时交回核对。四格用于保留过程和结果的不同观察，不是系统自己签发无错证书，不能排除隐藏遗漏。

## 判断后怎样学习

保留作决定时可知资料与规则版本，再看结果。只依据能定位的失误修改条件、分工、模板或工具；识别到处境改变则改规则，保持有效部分。有界低损害练习可用于发现错误；实际高后果任务不能借学习名义让用户承受不必要损失。新规则在新任务复测，已用于修订的例子不再称未见留出。

错误预算是资源/服务工程概念；不能把用户底线或对他人的伤害变成允许消耗的额度。清单、模拟、算术通过和名人实践都不是本系统真实用户效果。依据与实际阅读范围见[evidence-v2.json](evidence-v2.json)。
