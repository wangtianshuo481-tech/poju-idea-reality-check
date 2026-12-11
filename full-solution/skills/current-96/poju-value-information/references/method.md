# 判断还值得查什么方法契约

## 输入

当前请求、目标和底线、已确认事实及来源ID、已试动作、实际资源、拒答项与关键未知。账户、事项、分身和版本来自宿主认证，不接受模型自报身份。

## 当前任务例子

示例A=[100,-60]、B=[0,0]，两状态各0.5，EVPI=30；示例数不是个人概率。

## 输出与停止

行动分支、关键信息、取得成本、收益上界或定性判断、停止规则。

向宿主返回 assumptions、evidence_refs、action_draft、review_trigger 和零或一条 next_question；更新均为待核候选。能交出本轮可用成果就交付，不等完整人生表。未知前提写条件分支，用户暂停就暂停。

## 计算输入

values 是动作×状态数值表，actions、states 为名称；unit 声明同一效用或成本单位，direction 为 maximize 或 minimize。expected、evpi、evsi 还需可信 probabilities 且总和为1。evsi 另需 observation_outcomes 和状态×观测结果的 likelihoods，每状态观测概率总和为1。information_cost 与效用同单位。

算术示例：

```json
{
  "actions": [
    "A",
    "B"
  ],
  "states": [
    "high",
    "low"
  ],
  "values": [
    [
      100,
      -60
    ],
    [
      0,
      0
    ]
  ],
  "probabilities": [
    0.5,
    0.5
  ],
  "unit": "示例效用单位",
  "direction": "maximize"
}
```

示例数不是个人概率。指标只在输入假设下成立，不等于因果验证、真实效果或本人决定。
