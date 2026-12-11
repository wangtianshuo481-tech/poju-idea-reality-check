# A47 固定输入与成品盲化工具

这个工具实际完成固定输入、完整成品及费用校验、失败/未知状态冻结、元数据盲化和人工量规表。它不调用模型、不取得或创建密钥、不登录生产、不修改账户/额度，也不自动打分。A47 的真实模型和强替代产品盲评仍未完成。

## 生成待测包

```sh
node scripts/remaining/model-comparison.mjs --out ../a47-comparison-evidence
```

固定四题共两组：实际产品采用指定方法，与同一个报告模型上的普通直接指令对照，合计最多八次请求，均保留固定的 4000 输出 token 上限（当前产品首次普通任务的上限）。`inputs/` 包含逐字相同的问题、原始事实、方法固定版本/内容指纹和普通指令。`manifest.json` 记录题集指纹、准备时的源码提交及是否存在未提交修改。不得在看完结果后改题；改题需建立新目录。

`--execute` 是一个拒绝式前置核对：没有现成模型凭据、人工核对的价格或实际获准的产品会话/台账证据时，写出 `blocked` 并以退出码 2 结束；即使环境有密钥，这个离线导入工具也不会伪造会话或直接绕过真实产品调用。该路径尚未实现付费执行器。自动重试和自动修复均未启用。

## 收集实际成品

在已有获准会话或实际受控执行环境中，每题每组只运行一次。产品组走正常 handler、选定方法及预算/用量台账；普通指令组用同模型、同输入和同输出上限。不要新增搜索、私密资料、外部动作或发送消息。必须保留失败、完整成品、原请求/操作回执、模型、源码/方法版本、耗时及提供方 token 使用量。未知结果不得重发，应先核对原回执。

本工具只接收操作人员提供的捕获记录，无法独立证明外部记录真实。普通指令组不能被称为“已经对比了 ChatGPT/所有强产品”。其它强替代产品需另设获准的同题实际评审。

把 `prices-template.json` 的空值替换成人工核对的报价。填写价格来源与核对日，并明确设置 `confirmedByOperator: true`。金额单位为货币微单位（1单位货币 = 1,000,000 微单位），输入/缓存输入/输出价格均按百万 token；总预算必须有限。没有默认或模拟报价。第一次导入后，确认价格固定在该证据目录，不能静默换币种或价格。

单个捕获记录格式：

```json
{
  "caseId": "meeting-unknown-deadline",
  "arm": "product",
  "inputHash": "复制对应 inputs 文件中的 inputHash",
  "status": "completed",
  "origin": "operator_supplied_capture",
  "model": "实际模型标识",
  "providerRequestCount": 1,
  "maxOutputTokens": 4000,
  "durationMs": 0,
  "output": "完整交付作品，不删错误、尾部或失败条件",
  "receipt": {"id": "原始操作/请求回执标识"},
  "usage": {"input": 0, "cached": 0, "output": 0},
  "costMicros": 0,
  "product": {
    "sourceCommit": "实际40位源码SHA",
    "version": "实际站点版本",
    "method": {"id": "从inputs复制", "revision": "从inputs复制", "contentHash": "从inputs复制"}
  }
}
```

普通指令组用 `arm: "plain_same_model"`、`method: null`，不带 `product`。`status` 可以为 `completed/failed/unknown/blocked`；未知 token 和费用用 `null`，不能用零冒充已结算，可提供 `heldMicros`。`durationMs`、token、费用和方法指纹必须是真实记录，示例中的零只是类型占位。每组最多一次提供方请求，发生额外修复/重试的记录不属于这个八请求题集。

```sh
node scripts/remaining/model-comparison.mjs --out ../a47-comparison-evidence --prices ../confirmed-prices.json --import ../captured-result.json
```

同一记录重复导入不会新增；有不同内容、未知结果后来被另一结果替换、题目/方法/费用不符时拒绝覆盖。工具校验已知费用、未知预留与总预算，逐条写入证据。不要把认证头、密钥或原始含凭据的请求导入。

## 人工盲评

每题收齐两组成品后生成 `blind/<case>.md` 和 `blind/review.csv`；A/B 对应关系只在 `private/blinding-key.json`。不要向评审人提供 `private/`、原始记录或价格元数据。量规要求逐条核对事实、作品可用性、来源支持、要求和清晰度，未评项留空，记录具体原句和理由。评分不是模型自动裁判。

盲化只隐藏来源元数据；作品原文完全保留，因此模型在正文中的自我标识仍可能暴露来源。该工具不会宣称完全双盲或用户收益。`status.json` 永远不自动标 `passed`，收齐后仅为 `awaiting_manual_review`；有未知结果为 `incomplete_unknown`，强替代产品评审保持 `not_run`。

## 工具回归

```sh
node scripts/remaining/model-comparison-test.mjs
```

该回归只使用明确标注的合成工具夹具，覆盖无密钥阻塞、题目/方法/价格不符拒绝、完整成品保存、重复导入、未知结果不替换、费用上限、盲化与未评状态。真实模型调用和生产写入均为零。
