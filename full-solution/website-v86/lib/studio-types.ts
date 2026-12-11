import type { World, Place } from './world-types';
export interface ProfileDocument { provenance?:import('./material-provenance').MaterialProvenanceV1; id:string; name:string; text:string; hash:string; characters:number; origin:'owner_confirmed_text'; createdAt:string; }
export interface OriginProfile { id:string; label:string; roles:string[]; stage:string; region:string; interests:string[]; strengths:string[]; constraints:string[]; about:string; communication:'natural'|'concise'|'gentle'; documents:ProfileDocument[]; version:number; createdAt:string; updatedAt:string; }
export interface CustomSelfSkill {id:string;name:string;description:string;instructions:string;}
export interface SelfWorkspace { id:string; selfId:string; profileId:string|null; profileVersion:number|null; profileSnapshot:OriginProfile|null; profileContextVersion?:number; purpose:string; situationTags:string[]; situationText:string; situationKind:'real'|'considering'|'imagined'; publicTopics:string[]; publicKeywords?:string; publicKeywordConsent?:boolean; autoResearch:boolean; skills:string[]; customSkills?:CustomSelfSkill[]; version:number; createdAt:string; updatedAt:string; }
export type StudioWorld=World & {profiles?:OriginProfile[];workspaces?:SelfWorkspace[];studioContractVersion?:number};
export type SkillGroup='explore'|'career'|'study'|'expression'|'materials'|'records';
export interface SkillDefinition {id:string;name:string;description:string;needs:string;output:string;limit:string;category:'talk'|'sources'|'records'|'connections';action:'talk'|'materials'|'research'|'history'|'memory'|'unavailable';prompt?:string;available:boolean;defaultEnabled:boolean;group?:SkillGroup;steps?:string[];starter?:string;inputHint?:string;needsSelectedMaterial?:boolean;}
export interface HelpChoice {id:string;name:string;description:string;output:string;limit:string;skillIds:string[];requiresAI:boolean;available:boolean;action:'talk'|'materials'|'history'|'memory'|'unavailable';}
export interface DirectionTemplate {label:string;name:string;place:Place;purpose:string;description:string;helpLabels:string[];suggestedSkills:string[];}
export const ROLE_CHOICES=['学生','研究者','上班族','自由职业','创业者','正在转换身份','照顾家人','暂不定义'];
export const STAGE_CHOICES=['先认识一下自己','有想探索的方向','正处于变化中','只是好奇'];
export const INTEREST_CHOICES=['写作与表达','学习与研究','职业与工作','语言与跨文化','创作与设计','身心与日常','自然与生活','人际与交流'];
export const RESOURCE_CHOICES=['已有专业经验','有作品或研究','有一点空闲时间','有人可以请教','愿意慢慢试','暂时不确定'];
export const CONSTRAINT_CHOICES=['保留当前工作','保留当前学业','不额外花钱','时间有限','不想社交','暂不做决定'];
export const SITUATION_CHOICES=['了解就业方向','准备简历或面试','比较学校与专业','准备升学申请','推进研究或学习','探索创业想法','解决一个具体卡点','只是聊聊，还没决定'];
export const PUBLIC_TOPICS:Record<string,{label:string;query:string}>={writing:{label:'写作与创作',query:'业余写作 保留工作 创作经验'},research:{label:'学习与研究',query:'研究学习方法 论文阅读 公开资料'},career:{label:'职业探索',query:'职业探索 发展路径 公开访谈'},language:{label:'语言与跨文化',query:'语言学习 跨文化生活 公开经验'},creative:{label:'设计与创作',query:'设计创作 入门 公开案例'},daily:{label:'日常生活',query:'日常生活 兴趣 时间安排 公开经验'},nature:{label:'自然与观察',query:'自然观察 入门 生活'},communication:{label:'表达与交流',query:'沟通表达 经验 方法'}};
export const CORE_SKILL_IDS=['breakthrough','forecast','growth'] as const;
export const SKILL_GROUPS:{id:SkillGroup;label:string;description:string}[]=[
  {
    "id": "explore",
    "label": "探索与突破",
    "description": "说清想做什么，探索其他可能，保留自己的限制。"
  },
  {
    "id": "career",
    "label": "求职与职业",
    "description": "对照岗位、检查简历、练习面试，探索职业方向。"
  },
  {
    "id": "study",
    "label": "升学与研究",
    "description": "比较学校、核对申请要求、整理研究问题和计划。"
  },
  {
    "id": "expression",
    "label": "写作与表达",
    "description": "整理文字、翻译、写邮件草稿和练习交流。"
  },
  {
    "id": "materials",
    "label": "查找与读材料",
    "description": "公开查找、读懂材料、对照来源与不同解释。"
  },
  {
    "id": "records",
    "label": "记录与理解",
    "description": "回看这个分身的记录，明确留下或撤回理解。"
  }
];

// Runbooks belong to the selected method, not to external software permissions.
const SKILL_METHODS:Record<string,Pick<SkillDefinition,'group'|'steps'|'starter'|'inputHint'|'needsSelectedMaterial'>>={
  "breakthrough": {
    "group": "explore",
    "steps": [
      "核对想做的事和必须保留的条件；缺信息先问一个必要问题。",
      "区分已有事实、担心与未知，找支持和反对当前解释的依据。",
      "比较可选替代路径及各自代价，允许暂不行动。"
    ],
    "starter": "我想用破局 skill 讨论一件卡住的事。请先问我想做什么，以及哪些条件不能改变。",
    "inputHint": "说一件卡住的事；也可以先让分身提问。"
  },
  "forecast": {
    "group": "explore",
    "steps": [
      "核对想了解的变化、时间范围与保留条件。",
      "列出不同分支所依赖的假设和触发条件，区分材料依据与推断。",
      "说明关键差异、反例与未知，不替本人选择。"
    ],
    "starter": "请帮我做有条件的推演。先问清我想了解什么变化，再比较不同可能。",
    "inputHint": "说想比较的变化、选择或时间范围，不需要先作决定。"
  },
  "growth": {
    "group": "explore",
    "steps": [
      "接住本轮好奇的问题或明确选中的材料。",
      "区分外部观点、本人表达和未知，提出有依据的新角度。",
      "给一个可以拒绝的追问，不自动保存理解或安排任务。"
    ],
    "starter": "我想接触一个新角度，先陪我聊聊我好奇的事，不用安排任务。",
    "inputHint": "带来一个问题、想法或本轮选择的材料。"
  },
  "situation": {
    "group": "explore",
    "steps": [
      "听清本人想做的事和本轮表达。",
      "分别核对事实、考虑、担心、保留条件与未知。",
      "给一段可修正的理解；有歧义先问，不把考虑升级为决定。"
    ],
    "starter": "请帮我说清想做什么、想突破哪里。先问我一个问题就好。",
    "inputHint": "可以只写一句话，也可以请分身先提问。"
  },
  "perspectives": {
    "group": "explore",
    "steps": [
      "核对想探索的生活方向和不能改变的条件。",
      "展开一个明确标记为构想的小片段，不冒充现实或预测。",
      "保留可继续追问的差异，也允许本人拒绝这条可能。"
    ],
    "starter": "在保留我的重要条件下，陪我想象另一种可能。缺什么条件，请先问我。",
    "inputHint": "想看看什么可能？有哪些条件需要保留？"
  },
  "sources": {
    "group": "materials"
  },
  "source-check": {
    "group": "materials",
    "needsSelectedMaterial": true,
    "steps": [
      "只读取本轮明确勾选并实际供给的材料，标明原件、摘录或搜索摘要。",
      "解释主张、证据与限定，区分原文和自己的解释。",
      "说明材料没有支持什么、缺少哪些部分，不声称已读未供给的全文。"
    ],
    "starter": "请解释我本轮勾选的材料：它说了什么，有什么依据，又没能说明什么？",
    "inputHint": "请先在“这次参考的材料”勾选至少一份，再写想了解的问题。"
  },
  "compare": {
    "group": "materials",
    "steps": [
      "核对本人条件、保留限制和本轮允许参考的材料；不足先问。",
      "分别列出相似条件、关键不同和未知，并关联实际依据。",
      "保留different/later态度，不把考虑当决定，不推荐照搬整套人生。"
    ],
    "starter": "请对照我提供的条件和本轮材料，分开说明相似、关键不同和未知。缺信息先问我。",
    "inputHint": "说想比较什么；材料只在本轮明确勾选后供给。"
  },
  "rehearse": {
    "group": "expression",
    "steps": [
      "核对对象、场景、语气与本次练习目标。",
      "每次推进一小轮表达或对练，保留本人真实意思。",
      "根据已说内容给可修改的反馈，不替本人发送或承诺结果。"
    ],
    "starter": "我想先在这里练习一段表达。请问我想对谁说，以及希望是什么语气。",
    "inputHint": "说对象、场景和想表达的意思；不要求完整稿。"
  },
  "writing": {
    "group": "expression",
    "steps": [
      "核对用途、读者和本人明确提供的事实；缺信息先问或留空。",
      "按用途给提纲、草稿或改写，保留否定、限定与来源归属。",
      "标记待本人核对的内容，不编资历，不自动发送、提交或保存理解。"
    ],
    "starter": "请帮我整理一份可以继续修改的文字。先问我用途、对象和必须保留的事实。",
    "inputHint": "写给谁、做什么用？可贴原稿或勾选材料。"
  },
  "history": {
    "group": "records"
  },
  "memory": {
    "group": "records"
  },
  "reminders": {
    "group": "records"
  },
  "drive": {
    "group": "materials"
  },
  "calendar": {
    "group": "records"
  }
};
const BASE_SKILL_CATALOG:SkillDefinition[]=[
{id:'breakthrough',name:'破局 skill',description:'当一件事卡住时，陪你找出真正的阻碍，看看还有哪些走法。',needs:'在“想做的事情与突破点”说一件卡住的事，以及你想保留的条件',output:'卡点、支持与反对的依据、可选替代路径；你可以先不行动',limit:'不把担心当事实，不保证破局或成功，不强迫任务、决策或行动。',category:'talk',action:'talk',prompt:'请陪我拆解这件想做却卡住的事。先核对我想做什么和要保留的条件，再区分已有依据、我表达的担心和未知；用反例检查卡点，提出可选替代路径。不要保证成功，不强迫我行动，也允许我只是聊聊、拒绝或改主意。',available:true,defaultEnabled:true},
{id:'forecast',name:'预测 skill',description:'把同一件事放进不同条件里，看看接下来可能怎样发展。',needs:'说出想了解的变化或选择，再选择本轮允许参考的材料',output:'带假设的可能分支、各分支依据、关键差异和目前未知',limit:'只做条件推演，不是预知未来；不提供无依据概率，不把构想写成已发生的事实。',category:'talk',action:'talk',prompt:'请对我想了解的事情做有条件的推演，而不是预知未来。写清用到的本人条件和允许参考的来源，比较可能分支、触发条件、关键差异和目前未知；缺资料就承认未知，不给无依据概率或成功保证，不把我考虑的事当成决定，也不替我选择。',available:true,defaultEnabled:true},
{id:'growth',name:'成长 skill',description:'陪你接触新观点、整理新材料，发现自己愿意保留或改变的理解。',needs:'带来一个好奇的问题、最近想到的事，或明确选中的材料',output:'值得继续聊的新角度、与原有理解的差异，以及可拒绝的追问',limit:'不评分、不打卡、不默认每天都要成长；不自动修改理解或把构想当本人经历。',category:'talk',action:'talk',prompt:'请围绕我现在好奇或想理解的事情，和我一起接触新观点、整理本轮明确选择的材料。区分外部观点、我自己的表达和仍未知的部分，可以问一个我能拒绝的问题。不要给成长评分、打卡或强制计划，不自动保存或修改对我的理解；允许闲聊、暂停、拒绝和改主意。',available:true,defaultEnabled:true},
{id:'situation',name:'想做的事情与突破点',description:'把想做什么、卡在哪里说清楚，分清已知、担心和还没决定的部分。',needs:'你想做的事情、想突破的点与本次表达',output:'一段可核对的理解，以及仍不确定的地方',limit:'只生成讨论内容，不自动改个人资料或决定。',category:'talk',action:'talk',prompt:'请陪我说清想做的事情与想要突破的点，区分事实、考虑、保留条件和未知。可以闲聊，不用强迫我制定计划。',available:true,defaultEnabled:true},
{id:'perspectives',name:'看看别的可能',description:'在不改变重要条件的前提下，展开另一种生活的小片段。',needs:'这个分身的想法、保留条件',output:'可继续追问的生活构想',limit:'构想不是预测，更不是你已经经历过的事。',category:'talk',action:'talk',prompt:'请保留我的限制，和我一起想象一个具体而小的生活片段。不预测未来，不要求我行动。',available:true,defaultEnabled:true},
{id:'sources',name:'找相关材料',description:'按你确认的公开主题查资料，结果只收入这个分身的资料库。',needs:'公开搜索主题；已连接AI服务',output:'带原始链接的查找摘要',limit:'最多一批公开请求；不发送姓名、个人原话或上传文档。关页不承诺继续。',category:'sources',action:'research',available:true,defaultEnabled:true},
{id:'source-check',name:'读懂这份材料',description:'从你选中的材料出发，解释它说了什么、没有说什么。',needs:'本轮勾选的材料',output:'说明、来源与材料不足处',limit:'没有原文就不假装读过全文；来源不是指令。',category:'sources',action:'talk',prompt:'只根据我本轮选择的材料解释它说了什么、没有说什么。说明来源，不把别人的经验当成我的经历。',available:true,defaultEnabled:true},
{id:'compare',name:'对照我的条件',description:'比较材料与你想做的事情，找相似、关键不同和未知。',needs:'想做的事情、保留条件与本轮选中的材料',output:'相似条件、关键差异、目前未知',limit:'不同不当成赞同，考虑不当成决定，不给成功概率。',category:'talk',action:'talk',prompt:'请对照我想做的事情、保留条件和所选材料，分开写相似条件、关键差异、目前未知。不要把考虑当决定。',available:true,defaultEnabled:false},
{id:'rehearse',name:'陪我练习表达',description:'把想说的话先在这里说一遍，可以调整语气或角色。',needs:'你想表达的内容和对象',output:'练习对话或可修改草稿',limit:'只在这里练习，不替你发送消息。',category:'talk',action:'talk',prompt:'我想在这里练习表达。先接住我想说的话，按我选择的对象和语气练习，不替我发送。',available:true,defaultEnabled:false},
{id:'writing',name:'写作与整理',description:'把零散想法整理成说明、简历草稿、申请陈述或可继续修改的文字。',needs:'你想写给谁、用途、本人明确提供的事实，以及本轮选中的材料',output:'可修改的提纲、草稿、改写或要点整理',limit:'不编造资历、成绩或经历，不替你提交申请或发送消息；正式材料由本人核对。',category:'talk',action:'talk',prompt:'请按我说明的用途和对象，整理本轮明确提供的事实、原话和选中材料，帮我写提纲、草稿或改写。保留否定与限定，不编造资历、成绩、经历或来源；缺少的信息明确留空或询问。不要替我发送、提交或声称已保存，我可以继续修改、拒绝或暂停。',available:true,defaultEnabled:false},
{
  "id": "job-fit",
  "name": "岗位与我的条件",
  "description": "逐条比较岗位要求和你明确提供的经验，找已有证据和待核对处。",
  "needs": "岗位要求、本人明确提供的经历或授权资料；可以先说明缺哪份",
  "output": "有依据的满足项、未证实项、差距与待核对问题",
  "limit": "不捏造履历，不作招聘决定或承诺录用。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对目标岗位和本人提供的条件；缺岗位或经历先问。逐条对照要求，区分已给条件、部分支持和未提供的信息；已明确表达的否定或暂缓按原主体与时间保留，不再列为未提供；外部资格是否核实另列。指出关键差异及可核对的问题，不把缺证据等同没有能力。边界：不捏造履历，不作招聘决定或承诺录用。",
  "available": true,
  "defaultEnabled": false,
  "group": "career",
  "steps": [
    "核对目标岗位和本人提供的条件；缺岗位或经历先问。",
    "逐条对照要求，区分已给条件、部分支持和未提供的信息；已明确表达的否定或暂缓按原主体与时间保留，不再列为未提供；外部资格是否核实另列。",
    "指出关键差异及可核对的问题，不把缺证据等同没有能力。"
  ],
  "starter": "请帮我对照岗位要求和我提供的经历。先告诉我还需要哪份信息。",
  "inputHint": "贴岗位要求及愿意提供的经历，或先请分身提问。",
  "needsSelectedMaterial": false
},
{
  "id": "resume-review",
  "name": "简历检查与改写",
  "description": "检查简历是否说清你实际做过的事，并按用途提出可修改的写法。",
  "needs": "简历文字、求职用途、可选岗位要求",
  "output": "具体表述问题、基于原事实的改稿、需要本人补充的信息",
  "limit": "不虚构职位、成绩、数字或经历，不替你投递。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对简历原文、目标用途及不能改动的事实。检查事实证据、表达清楚程度和与岗位要求的联系。给保留原意的改稿，把未知数字或经历留空并提出问题。边界：不虚构职位、成绩、数字或经历，不替你投递。",
  "available": true,
  "defaultEnabled": false,
  "group": "career",
  "steps": [
    "核对简历原文、目标用途及不能改动的事实。",
    "检查事实证据、表达清楚程度和与岗位要求的联系。",
    "给保留原意的改稿，把未知数字或经历留空并提出问题。"
  ],
  "starter": "请检查我的简历，保留原有事实，不要编写成绩或经历。缺原文时先请我提供。",
  "inputHint": "粘贴简历文字；可补充目标岗位，不用上传未愿意提供的隐私。",
  "needsSelectedMaterial": false
},
{
  "id": "job-interview",
  "name": "求职面试练习",
  "description": "模拟一个面试官，一次问一个问题，按你的回答调整。",
  "needs": "目标岗位或面试类型；本人愿意提供的经历",
  "output": "逐轮练习、回答中的依据与可改进表达",
  "limit": "只是模拟，不代表招聘方意见，不保证面试结果。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。确认岗位、面试语言与想练的环节，缺信息先问。每次只提出一个与岗位相关的问题，等待本人回答。基于实际回答给具体反馈和可选改写，不替本人虚构经历。边界：只是模拟，不代表招聘方意见，不保证面试结果。",
  "available": true,
  "defaultEnabled": false,
  "group": "career",
  "steps": [
    "确认岗位、面试语言与想练的环节，缺信息先问。",
    "每次只提出一个与岗位相关的问题，等待本人回答。",
    "基于实际回答给具体反馈和可选改写，不替本人虚构经历。"
  ],
  "starter": "我想练习求职面试。请先问我的目标岗位，再一次只问一个面试问题。",
  "inputHint": "说岗位、语言或想练的题目；没想好也能先聊。",
  "needsSelectedMaterial": false
},
{
  "id": "career-transition",
  "name": "职业转向探索",
  "description": "从已有经验与想保留的条件出发，看看转向的差异和未知。",
  "needs": "当前经验、候选方向、想保留的工作或生活条件",
  "output": "可迁移经验、关键差异、未知与可选了解路径",
  "limit": "不默认辞职、搬家或转行，不作收入保证。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对本人是在了解、考虑还是已决定，以及要保留的条件。把已有经验与候选方向的要求分开对照。列关键差异、风险和仍需了解的问题，允许暂不改变。边界：不默认辞职、搬家或转行，不作收入保证。",
  "available": true,
  "defaultEnabled": false,
  "group": "career",
  "steps": [
    "核对本人是在了解、考虑还是已决定，以及要保留的条件。",
    "把已有经验与候选方向的要求分开对照。",
    "列关键差异、风险和仍需了解的问题，允许暂不改变。"
  ],
  "starter": "我想了解职业转向的可能，但不代表已经决定改变。请先问我想保留哪些条件。",
  "inputHint": "说目前经验和好奇的方向；可以明确暂不作决定。",
  "needsSelectedMaterial": false
},
{
  "id": "school-compare",
  "name": "学校与专业对照",
  "description": "把学校、专业或研究室放到同一组条件下比较。",
  "needs": "候选学校或专业、本人条件、实际提供的要求材料",
  "output": "逐项差异、依据、目前未知和需要核对的官方信息",
  "limit": "未供给或未查证的要求不能冒充最新事实，不保证录取。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对比较对象及本人重视的条件，不假定已决定申请。按相同维度比较实际提供的来源，区分原件与转述。指出关键不同、资料缺口和需要本人进一步核对的信息。边界：未供给或未查证的要求不能冒充最新事实，不保证录取。",
  "available": true,
  "defaultEnabled": false,
  "group": "study",
  "steps": [
    "核对比较对象及本人重视的条件，不假定已决定申请。",
    "按相同维度比较实际提供的来源，区分原件与转述。",
    "指出关键不同、资料缺口和需要本人进一步核对的信息。"
  ],
  "starter": "请帮我比较学校或专业。先问我候选对象和最在意的条件，不要假定我已经决定申请。",
  "inputHint": "写候选学校、专业或研究室；可勾选官方要求材料。",
  "needsSelectedMaterial": false
},
{
  "id": "admission-check",
  "name": "申请要求核对",
  "description": "逐项看清申请条件、材料要求和本人尚未确认的信息。",
  "needs": "实际招生要求与本人明确提供的条件",
  "output": "必需或可选要求、已有证据、待补材料与未知",
  "limit": "不以资料不足判定本人不合格，不保证录取或替你提交。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。确认申请项目、目标批次及实际提供的官方要求。逐项区分必需、可选、本人已证实与尚未提供的条件。列资料缺口及需要询问官方的事项，不推断未知资格。边界：不以资料不足判定本人不合格，不保证录取或替你提交。",
  "available": true,
  "defaultEnabled": false,
  "group": "study",
  "steps": [
    "确认申请项目、目标批次及实际提供的官方要求。",
    "逐项区分必需、可选、本人已证实与尚未提供的条件。",
    "列资料缺口及需要询问官方的事项，不推断未知资格。"
  ],
  "starter": "请核对申请要求和我提供的条件。先确认要看哪个项目、哪个批次，以及有哪些原文。",
  "inputHint": "贴招生要求和你愿意提供的条件，或先请分身问清范围。",
  "needsSelectedMaterial": false
},
{
  "id": "research-proposal",
  "name": "研究计划整理",
  "description": "把研究想法整理成问题、依据、方法和限制清楚的草案。",
  "needs": "研究兴趣、已有事实、可用条件与选择的来源",
  "output": "研究问题、背景依据、方法草案、限制与待核对处",
  "limit": "不编实验、数据、文献或创新性结论，不保证发表。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对研究问题、用途、已有成果与可用条件。区分已知证据、拟研究假设和仍未知的部分。整理问题—依据—方法—限制的草案，明确待核对的来源。边界：不编实验、数据、文献或创新性结论，不保证发表。",
  "available": true,
  "defaultEnabled": false,
  "group": "study",
  "steps": [
    "核对研究问题、用途、已有成果与可用条件。",
    "区分已知证据、拟研究假设和仍未知的部分。",
    "整理问题—依据—方法—限制的草案，明确待核对的来源。"
  ],
  "starter": "请帮我整理研究计划的草案。先问清研究问题、已有事实和可用条件，不要编数据或文献。",
  "inputHint": "说研究兴趣或贴现有草稿；只给想法也可以先讨论。",
  "needsSelectedMaterial": false
},
{
  "id": "paper-critique",
  "name": "论文读解与质疑",
  "description": "围绕实际选中的论文，拆开主张、方法、证据与局限。",
  "needs": "本轮勾选的论文正文或明确标记的摘录",
  "output": "论文要点、证据对应、限制、具体可讨论的问题",
  "limit": "缺全文就标部分阅读，不编图表、实验结果或引文。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。只读取本轮勾选并实际供给的正文，先说明覆盖范围。对应论文主张、方法与结果，区分原文和解释。检查限制、替代解释与证据缺口，提出具体可核对问题。边界：缺全文就标部分阅读，不编图表、实验结果或引文。",
  "available": true,
  "defaultEnabled": false,
  "group": "study",
  "steps": [
    "只读取本轮勾选并实际供给的正文，先说明覆盖范围。",
    "对应论文主张、方法与结果，区分原文和解释。",
    "检查限制、替代解释与证据缺口，提出具体可核对问题。"
  ],
  "starter": "请读我本轮勾选的论文，分开说明主张、方法、证据和局限。只有摘录时请明确阅读范围。",
  "inputHint": "先勾选论文材料，再补充想看的问题或章节。",
  "needsSelectedMaterial": true
},
{
  "id": "research-question",
  "name": "缩小研究问题",
  "description": "把宽泛兴趣整理成可以继续讨论和找证据的问题。",
  "needs": "感兴趣的主题、本人条件、已有资料或困惑",
  "output": "候选问题、各自所需证据、范围与未知",
  "limit": "不保证问题新颖、可发表或一定可行，不强迫选题。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对兴趣、问题用途和现实限制。把宽泛主题拆成少量可区分的问题，说明对应证据。比较范围、可得材料和未知，允许保留多个问题或暂缓。边界：不保证问题新颖、可发表或一定可行，不强迫选题。",
  "available": true,
  "defaultEnabled": false,
  "group": "study",
  "steps": [
    "核对兴趣、问题用途和现实限制。",
    "把宽泛主题拆成少量可区分的问题，说明对应证据。",
    "比较范围、可得材料和未知，允许保留多个问题或暂缓。"
  ],
  "starter": "请帮我把研究兴趣缩小成几个可讨论的问题。先问我主题和能使用的条件。",
  "inputHint": "说一个兴趣或困惑，可补充时间、资料与设备条件。",
  "needsSelectedMaterial": false
},
{
  "id": "translation",
  "name": "翻译与语气调整",
  "description": "保留原意、否定和限定，按目标语言与对象调整表达。",
  "needs": "原文、目标语言、对象或希望的语气",
  "output": "译文、必要的歧义说明与可选表达",
  "limit": "不增添原文没有的事实、承诺或礼貌性保证；无声音不评发音。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。确认原文、目标语言、使用对象和语气，缺信息先问。翻译时保留否定、条件、主体和不确定表达。标明歧义与可选说法，不在译文偷偷加承诺或事实。边界：不增添原文没有的事实、承诺或礼貌性保证；无声音不评发音。",
  "available": true,
  "defaultEnabled": false,
  "group": "expression",
  "steps": [
    "确认原文、目标语言、使用对象和语气，缺信息先问。",
    "翻译时保留否定、条件、主体和不确定表达。",
    "标明歧义与可选说法，不在译文偷偷加承诺或事实。"
  ],
  "starter": "请帮我翻译并保留原意。先问目标语言、使用对象和语气，再处理我提供的原文。",
  "inputHint": "贴原文，并写目标语言；对象和语气可以选填。",
  "needsSelectedMaterial": false
},
{
  "id": "email-draft",
  "name": "邮件草稿",
  "description": "按对象、目的和明确事实，写一封你能继续修改的邮件。",
  "needs": "收件对象、目的、本人确认的事实和希望的态度",
  "output": "主题、正文草稿与需要本人核对或补充的位置",
  "limit": "只写草稿，不替你发送；不编对方说过的话或本人承诺。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。确认收件对象、目的、事实和语气；缺关键信息先问。据已提供事实组织主题、开头、核心请求和结尾。保留待核对处，不编承诺、附件或往来历史，也不代发。边界：只写草稿，不替你发送；不编对方说过的话或本人承诺。",
  "available": true,
  "defaultEnabled": false,
  "group": "expression",
  "steps": [
    "确认收件对象、目的、事实和语气；缺关键信息先问。",
    "据已提供事实组织主题、开头、核心请求和结尾。",
    "保留待核对处，不编承诺、附件或往来历史，也不代发。"
  ],
  "starter": "请帮我写一封暂不发送的邮件草稿。先问收件对象、目的和必须保留的事实。",
  "inputHint": "说给谁、为什么写、要表达的事实；可以贴需要回复的原文。",
  "needsSelectedMaterial": false
},
{
  "id": "language-practice",
  "name": "语言对练",
  "description": "在选定场景里一轮轮对话，纠正具体文字表达。",
  "needs": "目标语言、场景、希望难度",
  "output": "逐轮对练、文字纠错与更自然说法",
  "limit": "没有声音输入就不能判断发音，不冒充语言考试成绩。",
  "category": "talk",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对语言、场景和希望的难度。每次只推进一小轮，等待本人回答，不替本人说完。基于实际文字给必要纠错和可选表达，允许先不纠错。边界：没有声音输入就不能判断发音，不冒充语言考试成绩。",
  "available": true,
  "defaultEnabled": false,
  "group": "expression",
  "steps": [
    "核对语言、场景和希望的难度。",
    "每次只推进一小轮，等待本人回答，不替本人说完。",
    "基于实际文字给必要纠错和可选表达，允许先不纠错。"
  ],
  "starter": "我想做语言对练。请先问语言、场景和难度，一轮只说一小段。",
  "inputHint": "说想练的语言与场景，也可以让分身先给选项。",
  "needsSelectedMaterial": false
},
{
  "id": "source-quality",
  "name": "来源与证据核对",
  "description": "查看选中材料能支持什么，分清原件、转述与尚未核对的链接。",
  "needs": "本轮勾选的材料及其已有来源信息",
  "output": "来源归属、时效线索、主张证据和核对缺口",
  "limit": "没有实际联网就不声称已打开或验证网页，不凭网站名保证可信。",
  "category": "sources",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对实际供给的是原件、摘录、搜索摘要还是转述。对应作者、时间和主张，区分材料自述与已提供的证据。说明来源和时效缺口；未打开链接明确说尚未验证。边界：没有实际联网就不声称已打开或验证网页，不凭网站名保证可信。",
  "available": true,
  "defaultEnabled": false,
  "group": "materials",
  "steps": [
    "核对实际供给的是原件、摘录、搜索摘要还是转述。",
    "对应作者、时间和主张，区分材料自述与已提供的证据。",
    "说明来源和时效缺口；未打开链接明确说尚未验证。"
  ],
  "starter": "请核对本轮勾选材料的来源和证据。没有实际打开网页的部分，请明确标为未验证。",
  "inputHint": "先勾选材料，再写担心哪条主张或来源。",
  "needsSelectedMaterial": true
},
{
  "id": "fact-extract",
  "name": "提取可核对信息",
  "description": "从选中的材料整理事实、限定和来源，不混成本人经历。",
  "needs": "本轮勾选的文字材料",
  "output": "带来源的事实要点、原文限定、推断与未知",
  "limit": "不得把材料主张当已独立证明，不把他人事实写成本人事实。",
  "category": "sources",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。只读取本轮选中的材料，标明实际正文范围。提取与问题有关的事实性主张，保留主体、时间、否定和限定。把原文主张、解释、推断与未知分开，并对应已有来源。边界：不得把材料主张当已独立证明，不把他人事实写成本人事实。",
  "available": true,
  "defaultEnabled": false,
  "group": "materials",
  "steps": [
    "只读取本轮选中的材料，标明实际正文范围。",
    "提取与问题有关的事实性主张，保留主体、时间、否定和限定。",
    "把原文主张、解释、推断与未知分开，并对应已有来源。"
  ],
  "starter": "请从本轮勾选材料提取可核对信息，保留主体、否定和限定，分开原文与推断。",
  "inputHint": "先勾选文字材料；可写想提取的主题或维度。",
  "needsSelectedMaterial": true
},
{
  "id": "explanation-compare",
  "name": "比较不同解释",
  "description": "把同一问题的不同解释放在证据前比较，避免只听一个说法。",
  "needs": "问题、已知观察、候选解释或允许参考的材料",
  "output": "不同解释、支持与反证、能区分解释的观察及未知",
  "limit": "推理不是事实；不编造原因、数据或确定性，不强迫做实验。",
  "category": "sources",
  "action": "talk",
  "prompt": "按本技能步骤处理本人本轮问题。缺少必要输入先问，不编造事实；只使用这个分身已授权的上下文及本轮选择的材料。核对已观察到什么、哪些只是猜测，缺关键事实先问。列出少量不同解释，分别对应已有支持、反证与缺口。说明哪些可观察差异能区分解释，保留无法判断的结论。边界：推理不是事实；不编造原因、数据或确定性，不强迫做实验。",
  "available": true,
  "defaultEnabled": false,
  "group": "materials",
  "steps": [
    "核对已观察到什么、哪些只是猜测，缺关键事实先问。",
    "列出少量不同解释，分别对应已有支持、反证与缺口。",
    "说明哪些可观察差异能区分解释，保留无法判断的结论。"
  ],
  "starter": "请帮我比较这个问题的不同解释。先问清已观察到什么，再区分证据、猜测与未知。",
  "inputHint": "说问题和真实观察；没有候选解释也可先请分身提问。",
  "needsSelectedMaterial": false
},
{id:'history',name:'回看走过的片段',description:'翻看这个分身留下的原话、动作和改动。',needs:'这个分身的已有记录',output:'按时间排列、可加载更早内容的记录',limit:'原文保留不等于每轮AI都读到全部历史。',category:'records',action:'history',available:true,defaultEnabled:true},
{id:'memory',name:'留下重要理解',description:'由你明确选择哪些理解要留下，可以修改、撤回。',needs:'已有原话与本人确认',output:'有来源、主体、版本的理解记录',limit:'不会从一句闲聊自动断言你已作出人生决定。',category:'records',action:'memory',available:true,defaultEnabled:true},
{id:'reminders',name:'日常提醒',description:'在你选择的时间提醒回来看看这个分身。',needs:'产品端通知与定时服务授权',output:'定时提醒',limit:'当前未接入，添加技能不会创建真实提醒。',category:'connections',action:'unavailable',available:false,defaultEnabled:false},
{id:'drive',name:'连接云端资料',description:'把你明确授权的云盘文件带到这个分身。',needs:'产品端云盘授权与文件范围',output:'受授权控制的资料引用',limit:'当前未接入；开发助手拥有云盘工具不代表此网站已连接。',category:'connections',action:'unavailable',available:false,defaultEnabled:false},
{id:'calendar',name:'连接个人日历',description:'让分身参考你授权的时间安排。',needs:'产品端日历授权',output:'本次授权范围内的时间参考',limit:'当前未接入，不读取或自动写入任何日历。',category:'connections',action:'unavailable',available:false,defaultEnabled:false}
];
export const SKILL_CATALOG:SkillDefinition[]=BASE_SKILL_CATALOG.map(s=>({...s,...SKILL_METHODS[s.id]}));
export const ALL_AVAILABLE_SKILL_IDS=SKILL_CATALOG.filter(s=>s.available).map(s=>s.id);
// All built-ins plus the existing six explicitly authored local methods.
export const MAX_ENABLED_SKILLS=ALL_AVAILABLE_SKILL_IDS.length+6;
export function skillGroup(s:SkillDefinition):SkillGroup{return s.group??(s.category==='sources'?'materials':s.category==='records'?'records':'explore');}
export function skillExecution(s:SkillDefinition):'ai'|'search'|'local'|'unavailable'{return !s.available?'unavailable':s.action==='research'?'search':s.action==='talk'?'ai':'local';}
export const DEFAULT_SKILLS=SKILL_CATALOG.filter(x=>x.defaultEnabled).map(x=>x.id);
// These are user-facing ways to ask for help. They select the same per-self
// methods used by the existing service; they do not create software permissions.
export const HELP_CHOICES:HelpChoice[]=[
{id:'discussion',name:'对话探讨',description:'像日常对话一样提问、追问、解释问题，也可以只是随便聊聊。',output:'围绕当前问题的回答和可继续追问的内容',limit:'需要连接AI；不是完整ChatGPT功能或无限历史记忆的保证。',skillIds:['situation'],requiresAI:true,available:true,action:'talk'},
{id:'writing',name:'写作整理',description:'整理想法、写提纲、修改简历或申请陈述草稿。',output:'可核对、可修改的文字草稿',limit:'需要连接AI；不编造本人经历，不代发或代提交。',skillIds:['writing'],requiresAI:true,available:true,action:'talk'},
{id:'material-analysis',name:'材料分析',description:'解释本轮明确选中的论文、新闻或其他资料。',output:'材料要点、来源与无法确认的部分',limit:'需要连接AI；没有提供原文就不声称读过全文。',skillIds:['source-check'],requiresAI:true,available:true,action:'talk'},
{id:'expression-practice',name:'面试／表达练习',description:'练习求职面试、升学面谈或想说的一段话。',output:'练习对话、反馈或可修改的表达草稿',limit:'需要连接AI；练习不等于真实面试结果，不替你对外表达。',skillIds:['rehearse'],requiresAI:true,available:true,action:'talk'},
{id:'condition-comparison',name:'条件对照',description:'用你的条件比较岗位、学校、材料或不同走法。',output:'相似条件、关键差异、目前未知',limit:'需要连接AI；考虑不当决定，不给无依据的成功概率。',skillIds:['compare'],requiresAI:true,available:true,action:'talk'},
{id:'records',name:'记录／回看',description:'保存原话和资料，回看这个分身已有的记录。',output:'可以刷新找回的原话、资料和历史记录',limit:'记录与回看不需要AI；保存原文不等于每轮都读过全部历史。',skillIds:['history'],requiresAI:false,available:true,action:'history'},
{id:'daily-reminder',name:'每日提醒',description:'在你选择的时间提醒回来看看某件事。',output:'当前没有真实通知或定时发送能力',limit:'尚未接入；选择方法不会建立提醒，也不代表后台任务在运行。',skillIds:['reminders'],requiresAI:false,available:false,action:'unavailable'},
{id:'cloud-files',name:'连接云端资料',description:'在授权后，把选定的云盘文件提供给这个分身。',output:'当前没有产品端云盘连接',limit:'尚未接入；开发助手的连接不等于网站已获得访问权限。',skillIds:['drive'],requiresAI:false,available:false,action:'unavailable'},
{id:'personal-calendar',name:'参考个人日历',description:'在授权后，参考你选择的时间安排。',output:'当前没有产品端日历连接',limit:'尚未接入；不会读取或写入你的日历。',skillIds:['calendar'],requiresAI:false,available:false,action:'unavailable'}
];
export function helpChoiceEnabled(skills:string[],helpId:string){const choice=HELP_CHOICES.find(x=>x.id===helpId);return Boolean(choice?.available&&choice.skillIds.every(id=>skills.includes(id)));}
export function toggleHelpSkills(skills:string[],helpId:string){const choice=HELP_CHOICES.find(x=>x.id===helpId);if(!choice?.available)return [...skills];return choice.skillIds.every(id=>skills.includes(id))?skills.filter(id=>!choice.skillIds.includes(id)):[...new Set([...skills,...choice.skillIds])];}
export function topicsFor(interests:string[]){const keys=['writing','research','career','language','creative','daily','nature','communication'];return interests.flatMap(x=>{const i=INTEREST_CHOICES.indexOf(x);return i<0?[]:[keys[i]];});}
export function publicTopicQuery(topics:string[]){return topics.map(x=>PUBLIC_TOPICS[x]?.query).filter(Boolean).join('；');}
export function workspaceFor(world:StudioWorld,selfId:string|null){return (world.workspaces??[]).find(x=>x.selfId===selfId)??null;}
// Suggestions for NEW self creation only. Existing self IDs, names and purposes
// are never inferred or rewritten from these templates.
export const PURPOSE_CHOICES:DirectionTemplate[]=[
{label:'就业求职',name:'求职分身',place:'city',purpose:'围绕就业求职，梳理方向、对照岗位要求、整理简历并练习面试。',description:'想找什么工作、现有条件是什么、还缺哪些信息，一起说清楚。',helpLabels:['对话探讨','写作整理','条件对照','面试／表达练习'],suggestedSkills:[...DEFAULT_SKILLS,'writing','compare','rehearse','job-fit','resume-review','job-interview']},
{label:'升学申请',name:'升学分身',place:'atelier',purpose:'围绕升学申请，梳理学校或研究方向、理解要求、整理材料并练习面谈。',description:'比较学校和方向，保留条件与未知，不把考虑写成已经决定。',helpLabels:['对话探讨','材料分析','写作整理','面试／表达练习'],suggestedSkills:[...DEFAULT_SKILLS,'writing','compare','rehearse','school-compare','admission-check','research-proposal']},
{label:'研究学习',name:'研究学习分身',place:'atelier',purpose:'围绕学习或研究，理解资料、拆解卡点、比较解释并整理表达。',description:'从一个不理解的问题、一份论文或想学习的主题开始。',helpLabels:['对话探讨','材料分析','条件对照','写作整理'],suggestedSkills:[...DEFAULT_SKILLS,'writing','compare','paper-critique','research-question','explanation-compare']},
{label:'创业探索',name:'创业分身',place:'city',purpose:'围绕创业想法，核对需求与证据、比较条件、整理可讨论的方案。',description:'区分想法、已有事实和未知，不承诺盈利或强迫投入。',helpLabels:['对话探讨','条件对照','材料分析','写作整理'],suggestedSkills:[...DEFAULT_SKILLS,'writing','compare']},
{label:'职业转向',name:'职业转向分身',place:'city',purpose:'围绕职业转向，对照已有经验、想保留的条件与不同选择。',description:'探索其他方向，不默认你要辞职、搬家或立即作决定。',helpLabels:['对话探讨','条件对照','写作整理','面试／表达练习'],suggestedSkills:[...DEFAULT_SKILLS,'writing','compare','rehearse','career-transition','job-fit']},
{label:'自定义方向',name:'我的分身',place:'garden',purpose:'',description:'这些方向不是全部。可以自己命名、直接说想聊什么，也可以只是好奇。',helpLabels:['由你选择想要的帮助'],suggestedSkills:[...DEFAULT_SKILLS]}
];

/** Authorization epoch, independent of ordinary workspace editing versions. */
export function profileContextVersion(workspace:SelfWorkspace|null|undefined):number{return workspace?.profileContextVersion??1;}
export function eventInProfileContext(event:Pick<import('./world-types').WorldEvent,'profileContextVersion'>,workspace:SelfWorkspace|null|undefined):boolean{const expected=profileContextVersion(workspace);return workspace?event.profileContextVersion===expected:(event.profileContextVersion??1)===expected;}

// Stable JSON for creation receipts only. Scope/authentication still comes from
// the server, never this digest; it lets a device match its frozen submitted body.
export function canonicalCreationRequest(value: unknown): string {
 const encoded = JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
 if (typeof encoded !== 'string') throw new Error('建立请求无法核对。');
 return encoded;
}
export async function creationRequestHash(value: unknown): Promise<string> {
 const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalCreationRequest(value)));
 return Array.from(new Uint8Array(digest), part => part.toString(16).padStart(2, '0')).join('');
}
