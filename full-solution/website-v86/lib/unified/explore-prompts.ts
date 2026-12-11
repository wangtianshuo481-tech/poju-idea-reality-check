// 探索方向: task instructions for each model step of an exploration run (2026-11-12). These are instructions to the
// model, never shown on a page; the provider adds the shared data-not-instructions rule in front and, on English or
// Japanese pages, the output-language rule. Every step returns only its JSON schema; the server's guards decide what
// stands (verbatim sources, excerpts found in fetched pages, hard constraints, verified/completed states).
// Pure: no I/O.
export const PROMPTS={
 understand:'任务：处境理解（S01）和任务理解。输入是本人的一段自然语言陈述、可选的补充回答、限制、想避免的结果、可投入资源和已授权资料摘录。'+
  '1) items：把内容拆成 fact（可核对的事实）、preference（偏好）、constraint（本人说的限制）、inference（你的推断）、unknown（还不知道的）、self_judgment（本人对自己的评价，例如“我可能不适合研究”，只能是 self_judgment，不能当能力事实）。'+
  'fact、preference、constraint 必须给出逐字引文 quote（来自本人陈述时 source_type=user；来自资料时 source_type=material 并给 material_id），找不到逐字出处就写成 inference。不要编造。important 标出会影响路线选择的条目。'+
  '2) decide：一句话说明这次要决定什么。hard_constraints：不可违反的约束（只写本人说过的）。compare：优先比较的方面。'+
  '3) missing：缺什么信息。只有当缺失信息会改变路线筛选或安全边界时 critical=true，最多 3 条；其余 critical=false，并在 assumption 写出探索时先采用的假设。why 说明为什么重要。'+
  '4) constraint_suggestions：把本人明确说出的数字限制整理成结构化约束（金额用主币单位，例如 50 万日元写 amount=500000、currency=JPY；日期 YYYY-MM-DD；每周小时 hours）。没有明确数字就不要写。'+
  '5) title：不超过 20 字的标题。不要给建议，不要评价本人。',
 dimensions:'任务：模糊方向推演（S11）和分身设计的第一步（S07）。根据处境和任务理解，先列出 2–6 个可能的目标假设（goal、它代表的价值 values、意味着什么 would_mean），'+
  '再列出 4–10 个彼此不同的策略维度（name 简短，why 说明这个维度为什么值得展开），例如“留在原岗位内调整”“换行业同职能”“先学习再转”“副业试水”。维度是展开方向的角度，不是具体方案。'+
  '最后给 1–4 个可逆的低成本试探 probes（action、reversible、cost、tells_apart 指向能区分的目标假设序号）。不逼本人先选定最终目标。',
 branches:'任务：分身设计（S07）。按给定的策略维度生成 count 条探索分支。每条分支是一条有明确假设的可行路线：title 简短；hypothesis 写独特假设；mechanism 写它靠什么机制起作用；'+
  'key_resources 写关键资源（需要的钱、时间、技能、人脉，能估就写数字和单位）；tradeoff 写主要取舍；premise 写成立前提；dimension 写所属维度名；questions 写最多 4 个需要查证的问题。'+
  '不同分支必须在机制、关键资源、取舍或前提上实质不同，换个名字但机制相同算重复；不要重复 existing 里已有的机制。宁可少写，不要凑数；不要编造具体机构、数字或成功案例。',
 screen:'任务：轻量筛选。对每条分支判断是否值得继续深入：verdict=keep 或 out。out 只用于明显违反本人硬约束、想避免的结果，或前提与已知事实明显冲突的分支；不确定就 keep。'+
  'fit 0–3 表示与本人处境的契合程度。reason 一句话写依据，引用相关约束或事实。只返回输入里给出的 branch_id。',
 queries:'任务：证据发现（S02）。为每条分支列出 1–2 条最关键、可以用公开网页核对的主张 claims（例如资格门槛、费用区间、招聘要求、时间周期），'+
  'text 写主张本身，conditions 写适用条件（地区、时间、人群），query 写一条公开检索词。检索词不能包含本人的姓名、联系方式或私人资料。'+
  '普通主张写 check=public，gate_rule 写 null，person_conditions 写空数组。制度门槛（2026-11-15）：如果一条分支要靠某个法定身份或资格规则才走得通（例如在外国读书或工作的人毕业后留下工作、创业要换的在留资格或签证，执照，开公司的资本金等法定条件），为它另列 1–2 条门槛主张，排在这条分支的最前面：gate_rule 写规则的正式名称（例如“在留資格「経営・管理」”），text 写这条规则现在要求什么，query 写一条能查到政府官方原文的检索词（可以用 site:go.jp 这类限定，用规则所在国家的语言），person_conditions 写本人要满足、需要本人确认的条件（每条一句，例如“能否准备规定数额的资本金”），最多 6 条。处境显示本人在外国读书或工作时，毕业或离职后要换的在留资格、签证就是这类门槛。只为确实依赖某条规则的分支列门槛；多条分支依赖同一条规则时，gate_rule 写同一个名称（系统只检索一次）。不要凭记忆写具体数字；数字以检索到的官方原文为准。关于本人或某个具体的人、某家具体公司的情况（例如“朋友公司愿不愿意指定验收人”“主管会不会同意”），公开网页查不到：最多为每条分支再列 1 条，check=private，query 写空字符串，text 写成一句可以由对方书面回复证实或推翻的话；它不会被检索，只能靠本人记录的回执核对。',
 verify:'任务：证据核验（S03）。每条输入包含一个主张和一个已经打开的网页的文字（page_text）。如果主张是关于某个人或某家具体公司的内部情况，公开网页不能直接证明它，directness 只能写 indirect。判断这页对主张是 supports、contradicts 还是 unknown：supports 只用于摘录本身就说明了主张；摘录和主张相反、或给出了反例，判 contradicts；只是相关、要靠推论才能得出主张的，判 unknown。directness 写 direct（摘录直接陈述主张）或 indirect；boundary 写适用边界。'+
  'excerpt 必须是从 page_text 里逐字复制的一段原文（至少 20 字），用来支撑你的判断；找不到就把 verdict 写成 unknown，excerpt 写 null。date 只写页面上出现的发布或更新日期，没有就 null。'+
  '如果页面声明自己是转载，reprint_of 写原文网址，否则 null。applies 写这页说的内容是否适用于主张的条件（conditions）：yes 适用；other_region 页面说的是别的地区或国家；other_time 页面说的是已经不再适用的旧时期规定；other_group 页面说的是别的人群；unclear 看不出来。page_scope 从 page_text 逐字复制页面写明自己适用范围的那几个字（例如地区名、年份），没有就 null。effective_from 写页面上写明的、这条规定开始施行或生效的日期，换算成 YYYY-MM-DD（例如“令和７年１０月１６日に施行”写 2025-10-16）；页面没有写就 null，不要推算。不要根据记忆判断。',
 plans:'任务：把分支写成候选路线（CandidatePlan）。每条路线要写清：summary；why_fits 为什么适合本人（引用本人事实）；premises 前提；needs 资源需求区间（金额用主币单位和给定币种；weekly_hours_min/max 是这条路线每周需要投入的小时数，不是总小时数，在职兼顾的路线通常是每周几小时；未知写 null；不要编精确数字，宁可给宽区间）；'+
  'requires 写进入这条路需要的资格或条件（与本人的资格约束措辞一致）；tags 只能从 avoid_tags 里选，而且只在这条路线本身很可能造成这个结果时才列（例如保留现有工作和收入的路线，不要列“没有收入”）；reversibility 可逆性；months 时间区间；entry_conditions 准入条件；'+
  'dependencies 依赖顺序；risks 主要风险；counterexamples 反例（什么情况下这条路不成立）；unknowns 未知点；failure_conditions 失败或退出条件；'+
  'first_validation 最小验证动作（S05：具体动作、为什么现在做、需要的输入、能交出的产物、完成标准、退出条件、大约分钟数、花费），不能写“继续学习”这类笼统动作；fallback 备选方案。'+
  'conditions：列出 3–6 个决定这条路线能不能走的条件，每个写 text、kind、status、basis_id。kind=need 是这条路线需要的条件（依据成立就算满足），kind=obstacle 是挡在路上的情况（依据成立就算卡住），还没核实的挡路情况也写 obstacle。status=met 已满足，只能在本人说过（facts 里 stated_by_person=true 的 id）或 evidence 里有来源支持的主张（claim_id）时写；status=blocked 卡住，写已经确定挡住这条路的条件，同样要有依据；其余一律写 to_check 待核。basis_id 只能写 facts 的 id 或这条分支 evidence 里的 claim_id，没有依据写 null；check=private 的主张要靠对方的书面回复核对，相关条件写 to_check 并把它的 claim_id 写进 basis_id。'+
  '已核对的证据在 evidence 里，没有证据的地方写成未知，不要声称已核实。bottlenecks 是卡点诊断的结论：status=must 的卡点，路线的第一步要先回应它，或者在 unknowns 里说明为什么暂时不用处理。',
 diagnose:'任务：破局诊断（S04）和案例重建（S12）。输入有要决定的问题、硬约束、本人说过的情况 facts（带 id；stated_by_person=true 表示本人亲口说过或确认过）、这次查证的主张 claims（带 id 和核对状态）、读到原文的来源 sources（带 evidence_id 和逐字摘录）。'+
  '1) bottlenecks：写 2–4 个对结论有区别的卡点假说，可以同时为真。text 写卡在哪里；type 从 information（信息缺口）、capability（能力缺口）、external_wait（等待外部回应）、resource_conflict（资源冲突）、goal_change（目标或取舍还没定）、external_gate（资格、截止、名额这类外部门槛）中选；'+
  'explanations 写 1–4 个相互竞争的解释，至少一个会削弱你的首选解释；test 写一个低成本、可逆、真正能区分这些解释的观察或检验；changes 写检验结果会改变哪一步；basis_claim_ids 只能写输入里的 claim id 或 fact id。'+
  'claims 里 gate 不为空的是制度门槛（法定身份或资格规则）：本人是否满足还不清楚时，它通常就是该先验证的事，verify_first 的 outcomes 要写清满足、不满足时分别该优先哪条路线（只影响依赖这条规则的路线）。status：must 只用于有依据、不处理路线就不成立的问题；optional 是能改善但不阻断；none_found 是查过关键问题和明显反例仍没有发现阻断；insufficient 是关键材料不可读、条件未定或证据冲突。没有核对过的依据、也不是本人说过的情况，就写 insufficient。'+
  '外部门槛不能归因于本人不努力；不要做心理、医学或法律判断；模型共识、相似案例的数量、本人没有回复都不是机制。'+
  '2) main：一句话写当前最影响判断的卡点，以及凭什么这样判断。'+
  '2b) verify_first：在所有未知里，选一件最值得本人先去核实的事：它的不同结果会改变路线的取舍，而且核实代价低、本周就能开始。unknown 写这件事；why_first 写为什么先查它（会影响哪些路线、代价多低）；action 写具体做什么；steps 写 2–4 个步骤；minutes 大约分钟数；cost 花费；deadline_days 几天内应该有结果；'+
  'outcomes 写 2–3 个可能的结果：if 写看到什么结果，then 写这时路线判断怎样变，route_ids 只能写 routes 里的 id，effect 写 up（这些路线变得更可行）、down（这些路线降为备选或放下）或 switch（换到另一条）。不要写“继续调研”这类笼统动作。'+
  '3) cases：只在 cases_allowed=true 时写，最多 4 个；cases_allowed=false 时返回空数组。每个案例只根据 sources 里的摘录重建一个决策事件：episode 写谁在什么阶段做了什么决定；conditions 当时的条件；actions 实际做了什么；result 摘录里报告的结果；'+
  'causal_limits 为什么不能由此推出因果或照做就会成功；transferable_if 在什么条件下可能借鉴到本人身上；unknowns 摘录里没有的部分（当时知道什么、谁有权决定、资源属于谁、成本）。evidence_ids 只写 sources 里的 evidence_id。摘录没有写的不要补，写进 unknowns。',
 review:'任务：分身协调（S08）。比较这些候选路线，对每条给出 keep、merge（实质相同，into 写保留的那条 id）或 reject，并写理由。'+
  '先按“第一步实际做什么、主要靠什么资源、用什么换什么”把候选分组（例如都是先在现公司争取内部转岗的算一组）；同一组只保留一条最完整的，其余 merge 到它，除非你能在 reason 里写出它们在做法、取舍或前提上的具体差别。'+
  '硬约束没有通过（constraint=fail）的路线不能 keep。反证（counter_evidence）必须在理由中正视，不能因为多数路线相似就抹掉。conflicts 列出相互冲突的判断或证据。不要按票数决定事实。',
} as const;
export type PromptName=keyof typeof PROMPTS;
/** v3 D2 (2026-11-14): which core methods each exploration call carries out (the S-tags in the prompts above; screening is
 *  the keep / out decision of S08). Recorded on every call event with the method version and its original file id. */
export const PROMPT_METHODS:Record<PromptName,readonly string[]>={understand:['S01'],dimensions:['S11','S07'],branches:['S07'],screen:['S08'],queries:['S02'],verify:['S03'],plans:['S05'],review:['S08'],diagnose:['S04','S12']};
