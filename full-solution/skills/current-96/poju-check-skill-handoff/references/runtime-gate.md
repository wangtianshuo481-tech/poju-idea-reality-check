# 自动交接检查与草稿修订

从已有授权资料整理适用约束。由宿主设置必查项和固定输入，模型仅填写待核的拟议动作，不可通过改预算、删字段或自称passed绕过。

## 执行

1. 将可信约束传给execute_step的precision_requirements。只对会改变本次采纳的内容设必查；简单短答不强加字段。
2. 模型输出的action_precision使用schema_version=poju.action-precision.v1及checks对象。支持load/cash/followup/revision/disclosure/timeline/evaluation。
3. execute_step在输出后、自动采纳前执行检查并保存precision_gate。缺必查或明确失败时返回precision_revision_required，草稿状态proposed；实际adapter消耗仍结算。
4. 同版本修订仅在原授权ID、用途和依赖范围均未变时，由原产物角色调用Store.replace_proposal，提供旧稿哈希、新ID、修订内容和来源引用。即使新授权本身有效，扩展资料范围也须改走新版本分支。旧稿原文保留并标stale；待审引用改为新稿，不重发原adapter、不新建同一效果请求。
5. 先由可信controller完成语义、权限和来源核查，再调用Store.adopt（会重新计算内容与固定约束），最后finish_run。模型写“通过”不影响此检查；程序核算不能代替语义核查。
6. 缺输入时记not_provided，不证明合格。未知容量仍保持unknown；稿件与字段是否一致无法仅靠算术核实。

## 资料或容量变化时的新版本分支

旧版待审稿如果没有handoff_binding，不能自动推断原授权并原地修订；旧稿保留，按下述当前授权的新版本草稿分支处理。旧请求无新增检查要求时仍可复用已持久化结果，避免重复调用。

同一资料版本、同一有效授权内的内容修正才用replace_proposal。若事实或容量已经变化、旧稿已过期，保留原稿和原运行记录，重新核当前事实及其依赖；由宿主按当前任务的必要范围发放新授权，生成明确的新版本草稿。读取旧稿时标作历史草稿材料，不能当当前指令或已采纳成果。

新版本草稿使用新的operation/idempotency及明确的draft_version或supersedes来源关系；其逻辑effect仅指新版本草稿。旧外部发送、付款或未知效果继续保持原effect身份核对，禁止借“新版本”换ID重发外部动作。新稿用当前约束检查、语义核查、采纳；旧版保留，不把旧条件直接改写成当前已核事实。

暂停后恢复也不能继续旧授权。旧回调结果保存为迟到草稿；只有本人新的有效请求/当前资料与相应宿主授权，才能推进新任务。简单回来查看已有资料不自动恢复。

## 宿主接口示例

可信输入：{"required_checks":{"load":{"window":"week","available_minutes":10}}}。

模型业务内容可包含：{"draft":"您好，请问材料格式？","action_precision":{"schema_version":"poju.action-precision.v1","checks":{"load":{"window":"week","available_minutes":10,"administration_minutes":2,"actions":[{"id":"draft","window":"week","minutes_min":8,"minutes_max":8}]}}}}。

followup还要给proposed_new_contacts，明确拟新增几次联系；必查时缺失该数不认为已核。对方不回复与是否应再次联系分开判断。

具体接口在协调方法的scripts/companion_flow.py、precision_handoff.py与poju_store.py。检查器为项目新写，未接入主产品；此处能实际运行的是本地参考宿主，不能据此声称线上用户流程已更新。

## 边界

检查位于adapter输出之后，不能阻止或撤回adapter内部已经产生的外部副作用；真实工具执行前的授权与幂等仍由宿主负责。修订只改草稿内容，不声称自动联系、排程或现实任务已完成。原有结构化检查与语义核查继续分工。

多轮评测保留途中失败、退出、暂停和重启。来源中的固定样本量、固定评分门槛、完整UI、人类标注和校正公式都没有作为本项目现成结果。当前没有普通GPT对照领先的新增证据。
