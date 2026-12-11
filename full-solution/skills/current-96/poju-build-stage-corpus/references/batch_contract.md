# 批次契约与反例

## 最小输入

`batch_id`、正整数`scope_version`、`target_milestone`、`jobs`。里程碑依次是discovered、material_acquired、events_extracted、episode_reconstructed、claims_checked、coded、reviewed。该顺序是本方法的保守研究队列，不声称所有研究只能线性发生；新的研究路线另建有明确依赖的批次，不靠跳状态伪装完成。

每项工作有job_id、person_id、process_id、scope_version、state、milestones。state为queued/running/blocked/failed/paused/completed/cancelled。milestones中每个完成记录含status=completed、receipt_id、artifact_refs、source_refs；取得材料另有read_scope，重建另有episode_id与boundary，核对另有checked_claim_ids，编码另有metric_version和unit，复评另有review_run_id。未完成记录可用pending/partial/blocked/failed，不进入完成计数。

前置层级缺回执时，后层声明不能被统计为已完成。回执只表示声明的产物，应再抽查实际内容。以一份材料的完整读取重建两个阶段，不等于两部传记或两位独立人物。多个来源回指同一自述，只增加来源条目，不增加独立证据。

## 反例

- 20万个QID已导入，只有5个阶段重建：分别报告，不称20万人生已分析。
- 同一job_id重试三次：仍是一个工作；新的attempt_id记录执行次数。
- 来源只有目录、摘要或metadata：不能按全文读到或重建完成记账。
- 同人多个过程：人物数去重，阶段/工作分开；共同事件可多关联但不算独立干预。
- 旧来源/目标版本返回：保留回执供审阅，不自动接到当前批次。
- 失败、许可待核或材料撤回：暂停受影响工作，其他独立工作可继续。

## 方法来源与分工

批次成熟度、回执、状态和恢复规则是本项目原创设计。W3C PROV提供实体—活动—参与者及派生关系的概念启发；Datasheets for Datasets提供来源组成/采集/用途说明方向，不认证人生库或样本代表性。

- https://www.w3.org/TR/prov-overview/ ：本轮读概述、摘要及导论，未实现整个PROV标准。
- https://arxiv.org/html/1803.09010v8 ：本轮读动机与组成/用途问题相关部分，不照抄整套表。

单过程重建用poju-case-reconstruction；时间事件用poju-map-life-timeline；来源可用性用poju-register-research-sources；选择偏差用poju-audit-case-selection。这些分工不替代宿主实际工具和授权。
