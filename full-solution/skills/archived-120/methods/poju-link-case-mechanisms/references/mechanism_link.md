# 机制关联卡

保存当前目标与权限、案例人物/阶段、卡点、具体行动与支持、结果及未知、机制假设、迁移前提、重要差异、竞争解释、试探与回写。

脚本输入case_id、episode_id、user_goal、source_locators、mechanism_hypothesis、preconditions（id/status）、differences、competing_explanations、next_observation。前提状态为satisfied、establishable、unknown、unmet、not_applicable，关键前提未满足或未知时优先核查/建立。

运行：python3 scripts/audit_case_link.py < card.json。脚本不能核对原文、因果与执行权限；相似叙事、相同职业或年龄都不足以证明适用。

借鉴Gentner结构映射、Gick/Holyoak类比迁移研究中的关系结构与迁移条件，不移植其实验效果成人生预测。阶段口径属研究者设计时注明，不替古人倒填偏好权重。
https://groups.psych.northwestern.edu/gentner/papers/Gentner83.pdf
https://doi.org/10.1016/0010-0285(80)90013-4
