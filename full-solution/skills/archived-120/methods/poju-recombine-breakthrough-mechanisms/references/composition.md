# 组合契约

## 目录
- 连接规则
- 例子
- 脚本输入与结果

## 连接规则

机制是“在条件P下，以动作A改变M，以观察O决定下一步”的候选策略。可以组合，但不得把同一事实重复当独立证据。一个案例的许可、资金、名望、时机或团队不能无依据移入新案例。

工作状态至少分当前事实、计划产物、待对方接受条件和实际结果。角色视角不是真人资源。前方牵引可为认识、机会、真实受众、入口、资源或合作条件；后方推动包括可用成品、必要能力和反馈修订。两者不要求每案齐全，也不要求购买专家。

按依赖决定顺序和必要并行，按共同资源决定能否同时做。循环依赖可以需要小范围承诺、缩小试点、可替代证明或分阶段验收；没有实际解法时保留循环并明确待核，不把箭头画成成功。

## 例子

科研成果缺采用：先核受众真正要验证什么，做可承受小样；由有权受理者确认验收标准后，才讨论规模生产。演示、测试、标准、可生产、有人愿意用、正式采用是不同状态。

进修缺许可：已有能力不等于符合受理条件；向正式窗口核等效材料和申请。只能起草询问时，仍可交可复制正文，但不把许可状态改真。

## 脚本输入与结果

输入JSON含facts、operations和可选operation_receipts。facts以条件名映射{state:confirmed|unmet|unknown, kind:personal|external, evidence_ref:...}。外部confirmed缺evidence_ref时降为unknown并警示；它只是引用存在检查，不核引用真伪。操作依赖必须在operation_receipts中有{state:confirmed,evidence_ref:...}才视为已完成；没有实际回执时依赖为unknown，不因前一步草稿已准备而升级。

每操作含id、depends_on、requires(AND条件)、any_of(OR候选)、mode(prepare|execute)、external_action、authorization_confirmed、tool_available。脚本只给拓扑顺序与准备/执行的合同状态，**不执行**。操作的proposed_outputs始终为计划，不反写facts。

输出包括循环/未知依赖错误、每步precondition_state、preparation_state及execution_contract_state。准备可在未知条件下作条件式草稿；执行须条件满足、工具和真实授权由宿主核定。脚本读到的布尔声明不能代替真实宿主校验。
