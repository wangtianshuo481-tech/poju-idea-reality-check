# 破局AI

面向希望找到出路、学习实践、持续成长的人。三个长期对话入口：破局、学习与实践、复盘与方法制作。每个项目复用明确允许共用的处境和进展，保留独立对话。

本轮交付和实际验证范围见 [开发交付说明](docs/releases/PojuAI_Release_20261121.md)。现有用户记录和旧功能没有被替换为演示数据。

## 技术与运行

React 19、TypeScript、Vinext/Vite、Cloudflare Workers、D1。使用 Node 24 和 package.json 指定的 pnpm；保留锁文件。Sites 环境通过对应安装、构建、源码同步及发布流程运行。普通本地环境可以使用 `pnpm install --frozen-lockfile`、`pnpm dev`，仅在回环地址使用原有模拟身份。

本地 D1 数据和生产 D1 完全分开。首次本地构建后，执行 `node scripts/prepare-data.mjs /absolute/local-data-folder`，并确保预览使用同一文件夹。不要把本地测试记录或模拟身份搬进生产数据库。

模型密钥仅在服务器运行时配置；生产沿用现有 OPENAI_API_KEY / pojuai 绑定。没有有效服务、价格、费用上限或权益时，应用如实拒绝生成，保留输入。真实收费和外部发布需要各自有效的账号与配置。

## 检查

运行 `node scripts/growth/three-agents-test.mjs` 验证三入口、权限、固定方法版本、实践与复盘、暂停、遗忘、恢复和请求回执。

运行 `node scripts/growth/contracts-test.mjs` 检查新增英日界面文字、方法导出与恢复路径；其余回归见交付说明。

生产访问继续通过 Worker 的所有者策略保护。不得放宽该策略以便测试。隔离预览可使用已忽略的 `.sites-runtime/local-qa-sign-in` 开启原有的回环模拟登录；该选项只在 Vite serve 中读取，不影响生产 Worker。
