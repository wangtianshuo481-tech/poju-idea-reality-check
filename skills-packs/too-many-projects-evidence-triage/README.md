# 项目太多 / 还值得继续吗（I57+F42，免费，AI 生成）

纯 Python 标准库，零依赖、不联网、答案不上传。未经真人效果验证，零外部使用者。

照抄就能跑（在包根目录）：

```bash
python3 scripts/project_triage.py examples/synthetic_example.json
python3 tests/run_tests.py
```

输入格式见 `examples/synthetic_example.json`（合成演示输入；其中交题 2/交付 2/¥0
是本项目台账锚点，小时数是演示计划、不是实测）。自己的项目照同一结构写 JSON：
陌生人信号查不到写 `null`（显示 unknown，不当 0）；外部证据须自己真查、带 URL 与局限；
每个项目必须有只改一个变量的小测试和事前停止线，缺了就判「不可排」。

它不做的事：不扫 git 历史、不查市场、不打总分、不算成功概率、不替你在多个可跑项目里选。
