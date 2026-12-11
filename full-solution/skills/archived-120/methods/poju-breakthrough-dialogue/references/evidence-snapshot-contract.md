# 检索快照与严格类型

接入`poju_runtime.py`时，明确区分材料当前存储表示、检索回执、语义核验及外部结果。

- 新回执固定每份所读表示的指纹，含正文（若实际提供）、摘要、读取层级、使用范围、来源与可见范围；不以ID存在替代版本一致。
- 同ID替换或直接数据库改正文，旧回执均不能继续支持引用。对未重抓的外部URL不声称检测到站点内容变化。
- 自动增补旧研究库字段，不自动升级旧回执；旧回执须重新检索。
- `verified_current`和`revoked`要求Python/JSON真正布尔值；字符串`false`、0/1及null不作隐式转换。
- 正文、摘要和元数据各自按实际读取范围保存；只读摘要不宣称读到完整原文。
- 快照通过后仍核命题是否被原文支持、来源时效、独立性与当前入口；`semantics_verified=false`和`real_world_effect_verified=false`不能被界面抹掉。

回归入口：`python3 -m unittest discover -s scripts -p 'test*.py'`。输入均为本地合成资料，不访问模型或外部服务。
