# 学生档案、持续对话工作台与升学指导：对标及实现边界

本轮依据 2026-11-19 用户要求，在原有私人站点上继续实现，不新建站点，不删除已有大学、研究室、导师目录，不扩大访问范围。用户已在 Sites 保存名为 pojuai 的密钥；不读取其明文。

## 官方对标与落地

| 一手来源 | 观察 | 本轮落地 |
| --- | --- | --- |
| WorkBuddy Conversation: https://www.workbuddy.ai/docs/workbuddy/Conversation | 中央持续对话，同一任务沿用上下文，侧边查看结果 | 工作台以持续对话为主；升学规划和各学校/研究室有各自记录，申请准备在同一工作区切换 |
| WorkBuddy Skills: https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Skills-Market | 市场卡片加号安装，已安装与市场分开 | 复用已有加号和固定版本任务创建，不重造已有几千条目录 |
| WorkBuddy Project: https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Project | 自动带入项目背景，资料、Skill、连接器各有职责 | 服务端从已授权个人档案、当前项目、明确选用本人文件和授权官方原件生成上下文 |
| JASSO: https://www.studyinjapan.go.jp/en/search-for-schools/school_search.php?lang=en | 学校和课程检索；官方声明非全量，要求确认最新信息 | 目标学校选填；现有覆盖提示保留，不把无结果当成不存在 |
| JPSS: https://www.jpss.jp/en/search/?search_x=1&tb=2 | 大学/大学院与课程层级分开 | 当前教育阶段与目标课程分开；本科、编入、硕士、博士、专业职、非学位研究生分开 |
| JPCUP: https://jpcup.niad.ac.jp/advanced-search.html | 学位、专业、地区、费用及支持条件 | 档案提供学科、授课语言、地区、年度总预算与资助偏好 |
| マイナビ: https://shingaku.mynavi.jp/zenkoku/search/seminar/ | 从研究主题发现研究室；精选介绍并非全国全集 | 先选兴趣方向，不要求先知道研究室名称；保留完整库和官方检索入口 |
| e-APPLY: https://e-apply.jp/ | 准备、注册、填写、付款、邮寄、受验票的多个阶段 | 指导明确区分准备与正式提交，不把网上登记当完成报名 |
| UCARO: https://user-support.ucaro.net/hc/ja/articles/7088657446927 | 学生统一账号与各校具体申请，期限及权限由学校设置 | 资源区提供官方入口；不假装连接了申请人账号或提交了申请 |
| TAO: https://admissions-office-users.freshdesk.com/ja-JP/support/solutions/articles/154000139476 | 材料进度、最终核对、确认，正式提交后不可随意改写 | 系统建议准备和核对；发送、付款、正式出愿仍由本人确认 |
| Stanford: https://gradadmissions.stanford.edu/apply/application-overview | 背景、项目、教育、考试、经历等分区 | 首次档案分为方向、当前情况、成绩经历、偏好；不把护照等正式申请长表塞进注册 |
| MIT EECS: https://www.eecs.mit.edu/academics/graduate-programs/admission-process/graduate-admissions-faqs/ | 不同材料可有不同期限，推荐人独立提交 | 指导提示分别确认网上提交、付款、推荐、邮寄/到达期限 |

WorkBuddy 文档说明的是公开产品行为，不等于取得了闭源后台。未复制登录后私人资料、推荐信、支付资料或账号。研究室是研究组织，不等于大学院；大学院/研究科/专攻/课程是教育和招生关系，导师是个人。

## 本轮实现

- 服务端兼容读取既有 OPENAI_API_KEY 及用户新保存的 pojuai；前者优先。密钥仅在服务端内存中使用，不进构建产物、返回体或数据库。旧 API 入口和统一工作台都使用同一解析规则。
- 明确操作的模型访问验证仅 GET 模型元数据，不发送个人资料、不生成答复。连接验证不证明账单余额或生成效果，仍需真实有预算调用验证。
- 首次档案所有背景项可空；“稍后完善”实际保存已进入工作台状态，不强迫学校或成绩；已有资料可再次修改。
- 学生可明确勾选在升学对话中使用档案；未勾选时聊天仍可提供一般建议，不读取档案内容。最多三份本人材料由学生主动选用，删除或授权改变会停止旧上下文的继续使用。
- 本人材料按已有解析结果读取，每份前 4,000 字、最多 20 片段，并向模型标明部分读取；不是校方资格或事实证明。官方原件只取当前项目已授权、与固定学校来源匹配的资料，最多四份，每份前 3,000 字，不冒充读完所有资料。
- 每个项目持续对话、服务端真实作业队列、两阶段保存答复、真实 token 用量和金额账本。没有预置对白替代真实 AI。发送必须有费用配置，未知调用不自动重发；取消只停止后续执行。
- 输入和未知写入请求按账户、真实/示例空间、项目隔离保存。未知结果保留原请求体、版本和幂等键，不把后续编辑拼进重试。
- 旧申请指导、固定 Skill 版本、本人原稿、权限、CAS、回执语义保持。新档案也进入已有申请指导的服务端快照，变化后旧答复不继续充当当前依据。
- 账户导出包含档案与聊天；撤回资料后不导出衍生回答。恢复不重建付费队列，不恢复新的档案使用授权。全部新增界面文案覆盖既有 24 种语言。

## 尚未完成或本轮不证明的内容

- 没有宣称日本/美国每所大学、所有研究室/教授、全部论文专利已抓取或做成经过有效性验证的 Skill。原有库保留，目录覆盖缺口仍在已有覆盖模块中展示。
- researchmap API 需要正式申请及指定使用范围，不能当匿名全量下载口：https://researchmap.jp/public/other-document/application 。论文/专利的可公开查看与可全文再分发不是同一许可。
- 未连接学生邮箱、TAO、UCARO 或 e-APPLY 账号，未发送邮件、缴费或出愿。本轮不是出愿代提交自动化。
- 尚未提供所有目标课程的完整、当年适用的招生规则，也未证明真实学生升学结果。资料缺少、旧年度、资格待确认的项目必须继续标明待核实。
- AI 费用上限由所有者选择，不静默赋予支出额度；保存密钥不自动启动付费指导。
