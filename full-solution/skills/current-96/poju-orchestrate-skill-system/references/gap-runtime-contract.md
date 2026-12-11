# 版本、记录与现实效果

按名称选择主责，按实际读取的字节保留版本；禁止由模型自报身份、授权或回执。

`audit_gap_catalog.py --catalog-root <连续对话总控路径> --skills-root <个人技能目录>`只读核对注册、正文、资源哈希与14项对应。通过只说明存储字节一致；实际宿主须提供加载和工具轨迹。

`validate_gap_record.py --input <内部记录JSON>`检查C02模拟与真实体验、B02结案与取得帮助、B08协助与独立能力、D02未知结果与重试、D03回放与现实增量、D04概率与重复观测的显式矛盾。可用stdin；不写记录、不调用网络、不认证来源。通过的字符串仍可能是假回执。

记录键为gap_id与record，字段模板在各主责assets/gap-record-template.json。字段可未知，不能因信息缺失阻止可做的草稿。仅在作出强主张时要求对应证据。产物采用与持久写入仍由宿主负责。

路由字段与规则为参考实现，不代表真实自然语言意图识别。新方法按restore_capacity、explore_identity、access_resources、support_network、power_communication、intervention_review、adoption_path、switch_path、outcome_profile、support_effects、effect_comparison显式意图分发，旧意图保留。
