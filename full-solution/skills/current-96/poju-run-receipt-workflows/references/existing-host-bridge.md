# 复用原三Agent宿主

原poju-orchestrate-skill-system/scripts/poju_store.py中的Context必须由真实登录宿主构造。account映射tenant，case映射case_id，run.id映射action_id；原整数revision编码成poju-case-revision:<整数>，不以字符串排序判断新旧。

原对话工具的Scope.version（对应对话state.scope_version）、对话state.version和Store的case.revision职责不同，不能因都用整数就互换。此桥只绑定原Store的case.revision；身份/资料授权范围仍由原宿主核定。收件人键也由宿主按已核对象与正式地址绑定，不能凭名字或相似度合并别名，造成退订或回执误归属。

先用scripts/host_bridge.py的action_envelope固定语义渠道、接收者、当前正文与附件版本、workflow，将此完整envelope作为原Store.plan_run的payload。保留原idempotency_key与business effect_id，不为新层重建一个可能已经执行的动作。

check_binding对原Store做一致快照读取，核controller、当前事项状态、修订、planned状态和完整payload_hash。它不签发授权、不预留预算、不执行动作。register_projection只写动作观察身份，binding必须由可信宿主管理，不能接受模型自报已检查。

真实调度仍走原宿主能力、授权、预算和start_run。start_run重新核版本/暂停，也不是供应商幂等保证。新表不复制目标、用户事实、预算或学习结论。真实回执由原controller按旧合同写结果与复盘；run.succeeded不翻译成录用、到账或用户获益。

两份SQLite之间无分布式事务。生产将outbox与原动作在同一事务持久化，再按同一business effect_id驱动适配器。中断后先查原动作并修复投影，新库空记录不能证明外部未执行。暂停传播到投影和队列，迟到事实保留但不恢复后续。

运行scripts/test_host_bridge.py --legacy-store 按精确名称解析的当前poju_store.py路径，在临时数据中检查真实原Store与新层的身份、版本、暂停、未知效果和内容变化。本地衔接通过不等于主产品上线。
