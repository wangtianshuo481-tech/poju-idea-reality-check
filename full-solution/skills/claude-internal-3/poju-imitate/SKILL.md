---
name: poju-imitate
description: 破局模仿系统：做产品、页面、分发或交付前先查成熟机制库借机制，不重想；内部文档，部分路径指向原工作区。
---

# 破局模仿系统：查库借机制，不重想

版本：v1（2026-12-11）。地基：`~/workspace/poju_system/core_systems/imitate/`（红线/评分/模板）+ `library/`（108 机制机读库、17 代码、20 模板）+ `batch_2026-12-11/`（普查与规格）。市场有效性零证明：库里分数是事前排序，真测数字回来前不许宣称机制有效。

## 何时调用
- 做产品/页面/分发/交付前想招时：先查库，再上网。我们永远是知道最少的人，成熟机制大都有人做过。
- 遇到具体卡点（前 30 秒没人用完、承接丢人、归不了因、证据包临场凑、没流量）时，按场景查。
- 不调用的场合：已经有真数据指向明确一环时先修那一环；零曝光时不许用查库代替分发。

## 怎么查库
```bash
python3 ~/workspace/poju_system/core_systems/imitate/library/query.py --scene 测量
python3 ~/workspace/poju_system/core_systems/imitate/library/query.py --scene 前30秒 --min-score 80
python3 ~/workspace/poju_system/core_systems/imitate/library/query.py --scene 证据包 --usable
python3 ~/workspace/poju_system/core_systems/imitate/library/query.py --id B01
```
场景：前30秒/承接/测量/证据包/真人测试/分发/留存复盘/交付分享/定价后置/内部流程/明确不借。人读版 `library/INDEX.md`。库里没有的，才按 `imitate/README.md` 流程新拆（一次一个对象一个问题，填拆解 JSON，跑 gen_spec.py），拆完必须入库+工件或标不用，不许只留笔记。

## 怎么选机制
1. 先看硬门与状态，不先看分：红线（假结账/编分 TAM 百分位/合成样本/成功预测/$1 价格战/投票操纵）永久不借；收费类在收费主体与許可定下来前暂停；状态写等曝光/排队的，不许因为分高就盲上。
2. 再看资产：前置资产我们没有（受众/预算/后端/流量）的成功案例不可复制，A<1.5 直接放下。
3. 再按 S 排队，并记住便宜小项分虚高；同分先修测量断点，再谈功能。
4. 执行前强制查失败卡（library/templates/B11），说不出与失败案例的关键不同就不执行。
5. 许可：只借机制/流程/结构，自写实现；开源先读许可证并标在库里，无许可证只借思路；不抄代码、文案、品牌、素材、对方自报数字。

## 单变量上线
- 一轮只改一个变量，其余保持；事前写死过关线、停止线、样本量、期限（templates/B09），没有停止线不开工。
- 纯测量/摩擦/可信度卫生项也不搭车：搭了分不清变化是谁的。
- 无曝光数据不盲改承诺或堆可见功能（MASTER_QUEUE §八）；模板/备稿可本地先做，验效等真量。
- 工件在 `library/code/` 与 `library/templates/`，文件头有用法与验收；代码改动与正在改同一文件的人串行。
- 发布/联系人/花钱/收费仍须 Wang 点头，本 Skill 不授权对外动作。

## 回写真实数据
- 真测后把实际数字+日期写回 `library/mechanisms.jsonl` 对应行 `outcome`，并报父级回填 method_registry；未查到写未查到，不记 0。
- 样本不足记管线失败/inconclusive，不判机制死；到停止线就停并复盘差在哪一环，下一轮只改一个变量。
- ≥70 分机制连续两次真测不过关，先修 `imitate/SCORING.md` 锚点再拆新的；拆了很多仍零机制进真测，停扩库先分发。
- 改了 batch CSV 或新增工件后复跑 `library/build_library.py`，确认高分无工件清单为空。

## 已验证 / 未验证
已验证（2026-12-11）：query.py 场景查询真跑返回机制与工件；17 个代码片段 Node 测试过（含 B01 归因 6/6）。未验证：任何机制的市场效果、first30 曝光与提交（未查到）、模板在真实单上的时长。
