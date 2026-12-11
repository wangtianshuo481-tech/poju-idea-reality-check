# 破局完整方案（公开版）

产品已经上线，访客却没走到下一步？给网址和数字，指出最值得先改的一处，写清七天后看哪个数。

## 1. 直接跑诊断工具（先用这个）

只要 Python 3，不要 API key，不要安装依赖：

```bash
python3 diagnose/poju_diagnose.py https://your-site.com --visitors 500 --next-step 12 --users 3 --paying 0
```

网页版：

```bash
python3 diagnose/poju_diagnose.py serve
# 打开 http://127.0.0.1:8765
```

它真打开你给的公开页面，读标题、首屏、按钮、价格、证据和表单摩擦，再结合你的漏斗数字，只给一个先改项、具体改法、七天指标、过关线和停止线。抓不到就明说，不编页面内容。阈值是透明经验线，不是行业真理。

本地样本自测 3/3：申请等待页判下一步断裂、20 访客判样本太小、正常漏斗判页面无明显阻断。外部网站批量真测尚未完成。

## 2. 全部安全 Skill

- `skills/current-96/`：当前 96 个 poju-* Skill
- `skills/archived-120/`：2026-12-01 历史快照 120 个 SKILL.md（按名称去重 119）
- `skills/claude-internal-3/`：idea_validation_loop、poju-agent-ops、poju-imitate

把需要的 Skill 目录放进你的 agent 的 skills 目录即可。数量多不等于已验证：这些 Skill 未经真实客户和付费验证。

## 3. 网站 v86

`website-v86/` 是 GPT 版私人工作台源码的公开安全文本版：三个 Agent、项目、Skill 库、历史任务。它不是开箱即用的公开 SaaS：原登录依赖 ChatGPT Sites 身份头，需要自建登录、数据库（D1/SQLite）、模型配置和防滥用。先看其 README 与 package.json。

## 照实状态

客户 0、付款 0、真实付费验证 0。唯一真人正信号是具体诊断曾得到 4 位真人回复、1 人按建议改产品。不要把 Skill 数量、源码规模或合成测试当市场成立。

## 风险处理

公开前全量扫描：凭据样式、邮箱、私密站点、手机号、证件/长数字已脱敏；第三方复制目录、发布包、二进制字体/图片/资产未上传。清单见 `EXCLUDED_RISKS.tsv`。脱敏可能让个别测试夹具或数据字段变成 REDACTED/example/0；运行前请用你自己的配置，不要提交真实密钥。
