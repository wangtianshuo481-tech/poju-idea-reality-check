# 学习单元输入、输出与调度合同

## 计划输入

顶层字段：task_id、target_task、gap_kind、case_revision/current_case_revision、scope_revision/current_scope_revision、condition_id、budget_minutes、materials、segments。版本为正整数，当前与读取版本须一致。未知预算为null，不按0或无限资源处理。

材料条目：id、source_ref、available、allowed_use。后两者只有明确true才作本轮可用；脚本只检查声明，真实权益和读取回执仍由宿主/证据职能核查。

学习段：id、kind、task_ids、condition_id、minutes、material_refs、depends_on。kind为baseline/demo/practice/feedback/heldout/delayed_check。mode为diagnostic/practice/transfer/retention，省略时按原完整practice合同处理。diagnostic至少有baseline，practice保留demo/practice/feedback/heldout，transfer至少有heldout，retention至少有delayed_check。baseline不能依赖示范、练习或反馈；实际是否未受帮助和未暴露仍由宿主证据核对。任务身份由宿主分配并核对实际内容；字符串不同不能证明语义未见。

## 一个有界循环

1. 记录一个当前任务缺口及观察依据。
2. 采用与错误有关的短材料和示范，说明允许支持。
3. 让本人做一次练习，保留真实过程和产物。
4. 对差异给反馈，再安排不同但同类的任务。
5. 若需要保持，再约与用途有关的延迟观察；不套用统一7天或固定通过率。
6. 达到当前够用标准可维持或停止，缺外部入口时回到相应职能。

示范/练习/反馈中使用过的任务不能同时标为未见留出。heldout迁移任务与训练任务按ID初筛分离；delayed_check保持任务单列，允许重用已训练题，但不因此称为新任务迁移。保持是否满足真实延迟、额外练习和允许支持条件须由观察证据另核，计划可安排不等于保持已通过。脚本按ID初筛，语义相似、泄漏和实际帮助仍需内容检查。

## 输出与可写范围

输出学习计划候选、材料状态、时间和依赖、未知、具体下一步及下一观察。不得直接改用户能力、目标、来源事实、执行回执或阶段完成。宿主核对envelope、版本与权限后才采用计划；不要在本技能自建另一套认证身份。

计划结构通过不代表材料能教会、领域评价正确或用户同意执行。任务难度/工具/支持改变时重新明确可比范围，不能当作人的能力自然上涨或下降。

## 交回与停止

知识/技能需要未确立→诊断；规则/材料冲突→证据；时间/目标冲突→协调；方法/工具缺失→配置能力核查；真实练习结果→独立表现检查与一般复盘。已足够、暂停、失效或继续练习无相关价值时停止/缩小。保留已做成果及未完成原因。

可运行示例：在本技能根目录执行 `python3 scripts/check_learning_loop.py < references/synthetic_cases.json`。例子为合成声明，不是本人事实或实际学习结果。
