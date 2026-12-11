# 实际表单与多阶段办事编号

## 当前操作

1. 核雇主原表单、当前履历/求职信版本和本人真实经历；自动填好、人审、最终提交、雇主确认分开。

2. 行政申请按临时编号、正式编号、附件/控え、到达号、补正、结果公文分段，未核公开写入API时先交材料与入口。

3. 职业试做AI反馈与真实雇主意见分开；正式资源搜索不代表资格通过或提交成功。

## 实际接续

按当前事项按需接 poju-track-opportunity-signals、poju-resolve-service-cases。保留原目标、事实、范围、当前文件、外部对象、总预算与暂停；不另建平行总控。没有真实连接就先交可用材料或正确入口。

## 证据和范围

本轮是公开机制转化及本地参考。下列来源只支持各自实际读取范围；当前业务规则、本人资格、外部身份和实际取得需当前任务另核。组件/API、服务受理、供应商关单、用户取得、情绪体验和因果效果分开。

- LIFE001 Simplify Copilot Use Copilot to autofill applications
  https://help.simplify.jobs/help/articles/2415391-use-copilot-to-autofill-applications
  读取 完整可读正文重点L73–91；未运行扩展；未将首页Autopilot与本页Copilot合并成同一自动提交能力
- LIFE029 マイナポータル / ぴったりサービス Electronic application API (2026 update)
  https://developers.digital.go.jp/documents/mynaportal-api/specification/eshinsei/
  读取 官方2026-06-16公开、2026-10-01更新，L50–67；未接入或申报
- LIFE015 Forage How tasks work
  https://eabforage.zendesk.com/hc/en-us/articles/45260139568535-How-tasks-work
  读取 官方帮助2026-11-24更新；正文L33–81；未进入真实模拟账户
- LIFE020 e-Gov electronic applications Electronic application API v2
  https://developer.e-gov.go.jp/sites/default/files/filebrowser/e-gov/redoc/redoc.html
  读取 官方v2接口局部读L789–968/L1272–1342/L2047–2083；未通读全部4268行或申请测试环境
- GHX034 jgrants-mcp-server digital-go-jp/jgrants-mcp-server 固定版本仓库与机制核查
  https://github.com/digital-go-jp/jgrants-mcp-server/blob/a3bd8d62076f83d897bd2d6ad8990d568637fc66/README.md
  读取 已读一手仓库元数据、README功能及边界段、固定许可（缺失处明示）；有固定版本完整原文件并核Git blob。

## 相关具体任务

- SOC-S08 练习回答中的本人经历补齐简历 输入 本人练习转写和当前简历 产物 每条建议回指本人原话
- SOC-S17 申请页面原位存职位与当前材料 输入 岗位原页和本人履历事实 产物 一个职位对应一套可编辑材料
- LC001 应聘表单的当前文件与最终提交确认 输入 当前履历、岗位表单、文件版本、本人资料 产物 逐字段审核清单和本次投递凭据
- LC002 offer延期请求与后续答复 输入 真实offer期限、条件、联系人、希望延期日 产物 针对当前offer的延期请求及答复记录
- LC007 研究岗位按领域任期与应聘渠道筛选 输入 研究方向、工作地区、任期、岗位和截止约束 产物 有原文链接的候选与应聘材料差异表
- LC008 申请凭证原件与可验证分享 输入 本人凭证文件、签发方、接收方要求 产物 验证结果及获准分享的当前文件
- LC009 失业后的收入住房多入口援助 输入 地区、需要类别、收入变化和当前家庭条件 产物 分项目候选、核资格项和材料清单
- LC011 日本行政申请的临时编号到正式控件 输入 地方政府、手续、必要身份和当前申报包 产物 临时/正式受理编号及控えZIP状态表
- LC012 e-Gov形式检查与错误补正 输入 手续ID、发送号、当前文件和授权 产物 形式检查结果、到达编号与补正任务
- LC013 资助发现后的截止与资格证据 输入 地区、事业类型、用途、截止与实际身份 产物 按项目ID关联的资助清单与规则核验表
- LC025 跨城面试的确认信行程合并 输入 现有确认邮件、面试时间地点和本人限制 产物 带来源的行程和冲突清单
- EXSC03 有限名额课程从发现到实际入学 输入 ['课程ID', '本人条件', '时间预算', '当前名额'] 产物 课程资格核对、入学请求与采用安排
- EXSC14 网页表单提交后网络断开 输入 ['当前填写版本', '表单URL', '提交时间', '可能request ID'] 产物 保存当前材料与待核状态，避免重复申请
