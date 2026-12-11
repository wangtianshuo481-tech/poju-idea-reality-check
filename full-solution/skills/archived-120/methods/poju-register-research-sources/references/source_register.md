# 来源登记契约

输入`purpose`为research_read/model_input/redistribute/commercial_serve之一，sources列表包含source_id、origin_id（未知可null）、version、locator、retrieved_on、read_level、derived_from、dependent_artifacts、use_evidence。read_level区分metadata/abstract/partial/full/unread/inaccessible，不按“full”字样验证实际阅读。

每条use_evidence含purpose、decision（allows/forbids/unknown）、evidence_locator；至少保留当前版本和用途的原始位置。脚本在同用途存在allows与forbids时记冲突，全部未知或无材料时记待核；仅allows时也只提议ready_for_host_review，不认证合法性。来源撤回或unread/inaccessible不产生可用材料判定。

hash_receipt可保存expected_sha256与actual_sha256；格式和一致性可检查，脚本本身不读外部文件，不认证这些值确来自实际字节。

来源派生有向图必须无环；引用原始URL不等于已经取得原件。origin_id聚类只是已声明家族，未知家族不计为新独立证据。可保留自身为原始origin，但derived_from不得自指。

## 本项目真实反例

官方元数据指CC BY-SA4.0、随附LICENSE指CC BY-NC-SA4.0时保留冲突，不将数据直接标为商业可用；独立CC0查询保留自己的请求、返回和过滤，不从冲突源换标签。此例用于状态处理，不在技能内分发原始人物数据。

下载200000个标识，与126582个标识有重合时报告去重并集；即使每份来源可用，也不能把ID集合称传记或阶段分析完成。

## 方法依据及边界

本登记结构是原创简化契约，借DataCite的标识、版本、关联、日期与权利信息，以及W3C PROV的派生关系方向；未声称符合完整标准。

- https://schema.datacite.org/meta/kernel-4.6/ ：本轮读4.6发布页、变更与文档入口。
- https://www.w3.org/TR/prov-overview/ ：本轮读概述、摘要、导论。

不复制这些标准长文，不继承其法律授权或信任认证。登记后由poju-ground-retrieval取得、poju-verify-evidence判断具体主张支持；来源目录本身不是已核实事实。
