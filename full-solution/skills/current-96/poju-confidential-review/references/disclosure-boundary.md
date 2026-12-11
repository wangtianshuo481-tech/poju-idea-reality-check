# 披露边界

当前用户要求深入理解与技能安装，不代表允许公开项目。内部完整分析可以继续。

| 分类 | 内部使用 | 对外 |
| --- | --- | --- |
| public_source_summary | 按需读自写摘要和公开链接 | 检查版权和是否混入用户方案 |
| internal_project | 本项目私有理解和工作 | 只用具体获准表述 |
| unpublished_implementation | 获准私有范围深读 | 不自动外传 |
| patent_draft | 获准私有范围审阅 | 不自动提交或公开 |
| personal_sensitive | 必要且获准时最小化 | 本技能默认不携带 |
| credentials | 不复制到技能或输出 | 不提交明文 |
| unknown | 先辨明来源和用途 | 不默认公开 |

当前允许创建技能参考、查询脚本与保密流程，验证后保存到用户私有技能工作区；不向公共GitHub、插件市场、网页发布。没有要求公开下载包，不为方便交付发布完整技能。

不假设其他代码仓库私有。转存别处前核对目标、可见范围及既有授权；安装不是向所有服务上传的授权。

可用通用技术词、公开文献号或竞品查研究，不把内部组合、实现和用户案例放进查询。必要外部服务无授权时先用本地方案，继续独立工作。

清单示例：

```json
{"root":"/absolute/allowed/folder","audience":"internal","release_authorized":false,"items":[{"path":"relative/file.md","classification":"internal_project"}]}
```

public只允许public_source_summary或approved_public_summary，且记录已有具体公开授权。不要要求用户重复固定口令；清单不能独立证明分类和授权语义，需要内容审阅。
