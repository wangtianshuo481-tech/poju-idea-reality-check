# v76 日本升学资料增量

2026 年 11 月 20 日的资料批次为 `jp-admissions-platform-20261120-v1`，规范化发布内容 SHA-256 为 `a21921223757d42ba2cf745799260e44552fc2bb164206c04d83e2047adae8a5`。本次以マイナビ進学和 JAPAN STUDY SUPPORT 的公开目录发现线索，再从校方公开材料核对机构、原名、所属、职称和研究方向。七份批准清单、法政大学 50 组跨院系身份裁决及逐行来源对照保留在本次验收材料中。前端、语言包与原目录归档源码均与 v75 相同。

| 核对结果 | 数量 |
|---|---:|
| 来自 231 个来源范围的原始候选行 | 1,886 |
| 新增独立 Skill | 1,454 |
| 与现有记录核实为同一实体 | 157 |
| 与本批其他行核实为同一实体 | 50 |
| 姓名、所属或来源仍有歧义，保留待查 | 225 |

1,454 个新实体分布在 27 所大学的 213 个实际追加范围内。其中 1,157 份是教员 Skill，429 位获大学院教员来源确认，728 位的学段未定。297 份归入研究室类，其中 216 份明确为研究室，66 份明确为学部ゼミ，15 份的学段或类型仍按原有分类待核。144 份独立列明资料的时间范围，保留原始年份与本次核对日期。招生资格、当期接收和事前联系条件需要另查目标年度募集要项。

## 运行与回执

在现有登录鉴权下访问 `GET /api/v2/ref/stats` 或 `/api/v2/ref/coverage`，由原名录启动程序尝试追加。参与学校须存在且处于有效状态，校方来源须与相应学校登记域匹配。进行中的完整目录导入或预备发布会让增量等待。安装器比较同校名称、研究室后缀和网址与既有资料，包括独立于数据库分发表的 87 个内置教员档案。每条记录仅插入首个修订。批次认领、插入和实际新增计数在同一事务提交。若在身份快照与提交间出现新记录，本次不安装，后续读取重新核验。撤回过的同版本保留撤回状态。

部署后的实际落库要看对应 `ref_batches` 回执与 `ref_items` 新批次记录。固定的本地验收值为研究室类新增 297、教员新增 1,157。生产存在运营人员后续核过的同人记录时，回执以实际写入量为准；候选冲突列于报告的 `skipped`。只读核对可使用以下 SQL。

```sql
SELECT id, state, digest, json_extract(report, '$.roster') AS added,
       json_array_length(report, '$.skipped') AS skipped
FROM ref_batches WHERE id = 'jp-admissions-platform-20261120-v1';

SELECT kind, state, COUNT(*) AS records FROM ref_items
WHERE batch_id = 'jp-admissions-platform-20261120-v1' GROUP BY kind, state;
```

仅运维账户可向既有 `POST /api/v2/ref/coverage/revert` 提交下列正文，单独撤回本批。操作会拒绝活动导入与后续修订，将本批活跃首版转为历史记录，保留原有任务和收藏引用。省略 `releaseId` 继续原基础批次撤回流程。

```json
{"confirm":true,"releaseId":"jp-admissions-platform-20261120-v1"}
```

## 文件与验收

运行下列命令可在全新的目录内生成一份独立文件清单，并为每个实体生成 `<Skill ID>/SKILL.md`。同时生成的 `manifest.json` 分别记录文件字节摘要、站内技能结构摘要、完整实体摘要、版本和来源。打包程序据此逐成员验收。该增量 ZIP 有 1,454 个技能文件及一个清单，共 1,917,924 字节，SHA-256 为 `106eba46b5aac37d0a741b327ada300ad1b966155f6e33af45402e7b8e5f7d56`。

```sh
node scripts/b76/export-platform-skills.mjs ./japan-skills-export
node scripts/b76/platform-roster-test.mjs
node scripts/b76/platform-baseline-test.mjs
node scripts/b48/ref-roster-coverage-test.mjs
node scripts/b60/information-roster-test.mjs
```

基于完整 v75 数据的隔离 API 重放得到 825 条大学记录、6,169 条研究室类记录、1,822 条教员记录及 105 个目录入口。8,356 条旧数据库修订逐字节一致，原有的 91 个分片分别通过原压缩及内容摘要检验。新实体逐条比对站内首版、完整内容哈希、技能结构哈希和独立文件。撤回测试覆盖越权账户、示例身份、错误批次、活动导入、后续修订、重复请求和固定版本收藏。原目录覆盖回归 141 项、既有补充批次回归 7,360 项均通过。
