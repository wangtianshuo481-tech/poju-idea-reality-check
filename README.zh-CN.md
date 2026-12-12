# 破局 — 想法现实检查

**这不是打分器。交想法、文件或网站都可以；先找出最危险假设和停止线。**

破局是一个个人项目。这个免费包帮你把手里已有的东西，整理成一个市场能回答的问题，免得你先花几个月把错的东西做完。

仓库：`poju-idea-reality-check` · [English](README.md)

## 快速入口

- **交想法、文件或网站：**https://poju-ai-check.pages.dev/?source=github ——免费第一轮 2026-12-11 至 12-24（JST），最多 5 份免费体检，现在不能购买。
- **70 个免费自测：**https://poju-ai-check.pages.dev/tests70/ ——AI 生成、未经真人效果验证、不查外部事实；答案只在本地。
- **先看成品：**[两次真交题，两次当轮交付](examples/two-real-deliveries.zh-CN.md)——公开帖匿名案例并写清诚实分母；这两单不计作客户或付款。
- **安装 Skill：**用下面的 Claude Code 命令，或看 Agensi 上的免费 [Poju Light 上架页](https://www.agensi.io/skills/poju-light)。目录上架不算市场验证；还没有公开页面的投稿，不在这里写成已上线。
- **公开交题：**[Issue #1](https://github.com/wangtianshuo481-tech/poju-idea-reality-check/issues/1)——只写你愿意公开的数字，绝不要提交私人文件或凭据。

## 在 Claude Code 里安装

本仓库也是一个 Claude Code 插件市场。在终端运行：

```bash
claude plugin marketplace add wangtianshuo481-tech/poju-idea-reality-check
claude plugin install poju@poju-idea-reality-check
```

然后启动 Claude Code，运行：

```text
/poju:poju-light
```

交想法、文件或网站都可以。这个 Skill 会分清事实与猜测、找出最危险假设，并写出一轮真实测试草案（过关、调整与停止线）。它不给想法打分，不做完整市场调研，也不替你执行测试。

不安装、只用本地副本试一次：

```bash
claude --plugin-dir ./plugins/poju
```

也可以不用插件、只用独立 Skill：把 `skills/poju-light/` 复制到 `~/.claude/skills/`。

**一条命令到底装什么：**Claude 插件里只有主入口 `poju-light`。2026-12-12 真跑 `npx -y skills add wangtianshuo481-tech/poju-idea-reality-check -l`（只列清单）只发现 2 个——`poju-light` 和 `single-question-evidence-check`——不是 Skill 全目录的 220 条一键全装；npx 实际落盘安装和 Claude CLI 安装在本机都未实测。其余 219 条目录入口在 `full-solution/` 下，可逐个浏览或复制；`current-96` 与 `archived-120` 有 95 个同名，只能装一套。

## 你有什么，就交什么

不用把所有东西硬压成一句话。

- **想法：**一句话或一段话都可以。
- **文件：**计划、研究资料、原型说明、表格，或已有项目资料包。
- **网站或产品：**已经做出来的东西，哪怕现在还没人用。

## 这个免费包做什么

1. 整理你已有的材料。
2. 分清事实、猜测和还缺的证据。
3. 列出这件事最可能死在哪里。
4. 找出最危险的一条假设。
5. 写出一轮真实测试草案，包括成本上限、过关线和停止线。

免费包帮你把问题问对。它不会把 AI 的意见冒充成市场证据。

## 怎么用

1. 先看[一页检查清单](checklists/before-you-build.zh-CN.md)。
2. 按你的材料复制一份模板：
   - [想法](templates/idea.zh-CN.md)
   - [文件或资料包](templates/files.zh-CN.md)
   - [网站或已有产品](templates/website.zh-CN.md)
3. 填好[最危险假设与停止线](templates/riskiest-assumption-and-stop-line.zh-CN.md)。
4. 如果你用 AI 助手，把[轻量 Skill](skills/poju-light/SKILL.md)和填好的模板一起给它。

## DIY Prompt：先把自己问住，再真查一遍

[复制我们自写的 Prompt 全文，再看同一道题真查公开接口的结果](diy-prompt/README.zh-CN.md)——真链接、带日期的数字、没查什么照实写。客户 0、付款 0，演示题目是破局自己。

## 免费清单：51 个冷启动案例

[51 个冷启动案例：哪些零受众能抄，哪些要钱要资历](datasets/51-cold-start-cases.md)——先看前置资产，再看数字。失败和警示样本不删，每条保留来源链接、数字口径和证据等级，另有 [CSV](datasets/51-cold-start-cases.csv)。

## 破局判自己

[“破局判自己”案例](examples/poju-itself-draft.zh-CN.md)写了方法、哪些事还没被证明。它不是客户案例。

[两次真交题，两次当轮交付](examples/two-real-deliveries.zh-CN.md)——2026-12-12 公开帖里的匿名案例，诚实分母一并写清（[English](examples/two-real-deliveries.md)）。这两单不计作客户或付款。

## 照实说

> 现状（2026-12-11）：客户 0、付款 0、公开校准样本 0。我们先公开方法、判自己的案例和空登记表；进入登记表的判定都在测试前锁定，判错也不删。

空的[公开登记表](calibration/README.md)在这里：样本 0，不声称准确率。只有取得材料主人许可的案例才入表；未获公开许可的案例数会披露，但不公开私人细节。没有编客户、好评、收入或成功故事；点赞、收藏和口头感兴趣，都不算市场验证。

## 免费包到哪里停

破局轻量包**不做**完整市场调研，不替你招募真人、投放、访谈、执行测试或复盘真实结果，也不保证想法一定能成。

免费第一轮为 2026-12-11 至 12-24（JST）：最多 5 份免费体检，客户 0、付款 0，现在不能购买。交想法、文件或网站：https://poju-ai-check.pages.dev/?source=github

不要在公开 Issue 里提交私人文件或凭据；见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 70 个免费自测和 Skill 全目录

- [70 个免费自测（可玩版）](https://poju-ai-check.pages.dev/tests70/)：10 个方向 70 个中文免费静态自测，AI 生成、未经真人效果验证；自测不查外部事实，结果只来自你自己的选择。静态源码：[tests70/](tests70/)（答案只在本地、不上传）。
- [SKILLS_INDEX.md](SKILLS_INDEX.md)：免费 Skill 全目录（220 条：主入口 + 现行 96 + 存档 120 + 内部 3；除主入口外未逐个实测）。
- [skills/single-question-evidence-check/](skills/single-question-evidence-check/)：单题证据核查小工具（离线、只用 Python 标准库；不联网、不编数字；目前零外部使用者）。

### 先做核心 15 个自测

AI 生成、未经真人效果验证；自测不查外部事实，答案只在本地、不上传。全部 70 个：https://poju-ai-check.pages.dev/tests70/

- [D22 产品做好了，为什么没人开始试？](https://poju-ai-check.pages.dev/tests70/d22/)
- [D23 有人来问，却为什么没有人付款？](https://poju-ai-check.pages.dev/tests70/d23/)
- [D25 用户问：为什么不用GPT？你能展示什么？](https://poju-ai-check.pages.dev/tests70/d25/)
- [F36 知道该做什么，却总是开始不了？](https://poju-ai-check.pages.dev/tests70/f36/)
- [F42 这条路还值得继续吗？怎样保住已有成果？](https://poju-ai-check.pages.dev/tests70/f42/)
- [A04 投了很多简历，卡点到底在哪里？](https://poju-ai-check.pages.dev/tests70/a04/)
- [A01 这份工作，我该留、谈，还是走？](https://poju-ai-check.pages.dev/tests70/a01/)
- [B13 离开AI提示，你还能做出来吗？](https://poju-ai-check.pages.dev/tests70/b13/)
- [B08 课程看懂了，为什么一做就不会？](https://poju-ai-check.pages.dev/tests70/b08/)
- [C15 研究做了很久，为什么没有可交付进展？](https://poju-ai-check.pages.dev/tests70/c15/)
- [E29 老板说的“做好”，到底指什么？](https://poju-ai-check.pages.dev/tests70/e29/)
- [G46 对方说有兴趣，怎样推进到一次真实合作？](https://poju-ai-check.pages.dev/tests70/g46/)
- [H52 消息发了没回复，下一步怎么判断？](https://poju-ai-check.pages.dev/tests70/h52/)
- [I57 几个方向都想做，现在先推进哪一个？](https://poju-ai-check.pages.dev/tests70/i57/)
- [J68 Skill越装越多，当前到底该调用哪几个？](https://poju-ai-check.pages.dev/tests70/j68/)

### 可跑的 Skill 包、公开交题和视频

- [skills-packs/](skills-packs/)：本仓已有 4 个免费、离线 Skill 包的入口；每包的局限以包内说明为准，目前零外部使用者。
- [公开交题 Issue #1](https://github.com/wangtianshuo481-tech/poju-idea-reality-check/issues/1)：发一个卡住的决定，只写你愿意公开的数字。不要提交私人文件、凭据或保密材料。网站入口：https://poju-ai-check.pages.dev/?source=github
- YouTube：[早安 / zaoan](https://www.youtube.com/@zaoanpoju)

## 目录

- `checklists/`：一页“先别开发”检查清单
- `templates/`：想法、文件、网站和停止线模板
- `skills/poju-light/`：轻量 AI Skill
- `examples/`：自判案例和两次匿名公开帖交付（不是客户案例）
- [diy-prompt/](diy-prompt/)：复制 DIY Prompt 全文，再看同一道题真查公开接口的结果
- [skills-packs/](skills-packs/)：4 个免费、离线 Skill 包入口（每包局限以包内说明为准，目前零外部使用者）
- [plugins/poju/](plugins/poju/)：Claude Code 插件（市场清单在 `.claude-plugin/`）
- [full-solution/](full-solution/)：完整方案公开版；包含什么、局限和排除了什么，见其 README
- `calibration/`：公开登记表格式，样本 0
- `datasets/`：51 个冷启动案例，含前置资产、证据等级和来源
- [SKILLS_INDEX.md](SKILLS_INDEX.md)：免费 Skill 全目录（220 条：主入口 + 现行 96 + 存档 120 + 内部 3；除主入口外未逐个实测）
- [tests70/](tests70/)：70 个免费自测（静态源码；答案不上传；可玩版 https://poju-ai-check.pages.dev/tests70/ ，AI 生成未验证、不查外部事实）
- [skills/single-question-evidence-check/](skills/single-question-evidence-check/)：单题证据核查小工具（目前零外部使用者）

## 许可证和品牌

本仓库文件按 [MIT 许可证](LICENSE) 提供。MIT 只覆盖本仓，不授予“破局 / Poju”名称或 logo 的使用权；见[品牌保留说明](BRAND.md)。完整方案公开版在 `full-solution/`；凭据和私人材料不在本仓。
