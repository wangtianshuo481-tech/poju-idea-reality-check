# UX37审查反例

从工程根目录运行。仅合成资料、真实当前处理器与隔离SQLite，无生产访问或真实provider。需要现有工程依赖。

先执行 `mkdir -p outputs/ux37`，再分别运行：

- `node scripts/ux37/merge-repro.mjs`
- `node scripts/ux37/draft-conflict-repro.mjs`
- `node scripts/ux37/retry-repro.mjs`
- `node scripts/ux37/retry-storage-repro.mjs`

retry两个脚本顺序相关。它们会写outputs/ux37中的临时生成文件/证据；这些断言确认当前反例存在，不能称产品已修复。原执行证据在docs/evidence/UX37-controlled-repros。副本字节与本轮已执行原件一致；只保存副本后没有重复运行。
