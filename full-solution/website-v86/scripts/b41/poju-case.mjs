// Synthetic model, search and web pages for the Q01–Q04 acceptance test and walkthrough (2026-11-15). The case is the owner's sentence
// 「我在日本读博，毕业后在研究岗、日本企业自动化和继续创业之间犹豫。」. Every model step of an exploration run gets a
// fixed answer written for this case, so the product's own pipeline (guards, checks, ranking, evidence rules, receipts,
// handoff) runs end to end without a real model and without network. This is NOT an AI analysis of the owner's
// situation: the run title says 【合成模型】, the pages live under example.org (IANA-reserved) and say 合成资料.
// Q02 fixtures: one institution's original page plus two reprints of it (one source group), a 2019 rule that is out of
// date, and a current rule of another country (wrong region) — both refute the startup claim if counted naively.
// Extra fields (conditions, check, applies, verify_first, …) are ignored by code that does not know them. A page counts for
// a claim only when it is about that claim (EXPECT); any other page found by the same words is judged unknown.

export const SENTENCE='我在日本读博，毕业后在研究岗、日本企业自动化和继续创业之间犹豫。';
const D={research:'研究岗',auto:'日本企业自动化',startup:'继续创业',mix:'组合与先后'};
const R=[
 {k:'acad',dim:D.research,title:'申请大学或公共研究机构的任期制研究职位',hypothesis:'博士毕业后最直接的研究路线是公开招聘的任期制职位（博士后、特任助教）。',mechanism:'按公募平台的招聘逐个投递，用博士论文和发表作为主要材料。',resources:'博士论文、发表、导师推荐。',tradeoff:'能继续研究、在留和收入有着落；但任期通常 3–5 年，创业项目的时间会被挤压。',premise:'你的研究领域在日本有定期公开招聘的职位。'},
 {k:'corp',dim:D.research,title:'应聘日本企业研究所的博士研究职',hypothesis:'企业研究所单独招聘博士，薪酬和稳定性高于任期制学术职位。',mechanism:'投递企业研究职的博士枠或中途采用，面试看研究经历和业务相关性。',resources:'研究经历、日语商务沟通、与企业领域相关的课题。',tradeoff:'收入稳定、在留稳定；研究方向要服从企业，创业多半要暂停或转副业（看就业规则）。',premise:'有企业研究所在招与你领域相近的博士。'},
 {k:'abroad',dim:D.research,title:'去海外做博士后',hypothesis:'海外博士后职位更多。',mechanism:'投递海外大学的博士后。',resources:'发表、推荐信。',tradeoff:'研究机会多，但要离开日本，和你说的三条方向都不直接相关。',premise:'愿意离开日本。'},
 {k:'dxjob',dim:D.auto,title:'以正式员工身份入职日本企业做业务自动化',hypothesis:'制造、物流等企业在招能做数据和业务自动化的人，博士的分析能力有优势。',mechanism:'应聘企业的 DX/自动化岗位，入职后负责入库、在库、销售等流程的自动化。',resources:'编程和数据处理能力、做过的自动化小样、日语沟通。',tradeoff:'收入和在留最稳；研究基本停下，创业要看公司的副业规定。',premise:'目标企业接受博士新人或中途转岗者做自动化岗位。'},
 {k:'pilot',dim:D.auto,title:'先给朋友公司做一次有验收人的自动化试做',hypothesis:'你已经帮朋友做过自动化，把它变成一次有范围、有验收人、有报价的试做，就能看出这是不是一门生意。',mechanism:'和朋友公司约定一个小范围（例如入库单核对），隔离数据做小样，由对方指定的人按书面标准验收。',resources:'已做过的自动化功能、朋友公司的业务流程和脱敏数据、每周 6–10 小时。',tradeoff:'投入小、反馈快；但在读期间收入有限，能不能有偿要看在留资格允许的活动范围。',premise:'朋友公司愿意指定验收人，并给出可以使用的数据范围。'},
 {k:'sier',dim:D.auto,title:'加入做业务自动化的系统集成或咨询公司',hypothesis:'系统集成公司长期需要会做自动化的人，能接触多家客户。',mechanism:'应聘系统集成或咨询公司的自动化岗位。',resources:'编程能力、日语沟通。',tradeoff:'见识多家企业的流程，但项目节奏由公司定，自己的产品很难同时推进。',premise:'这类公司接受没有业界经验的博士。'},
 {k:'full',dim:D.startup,title:'毕业后全职继续创业',hypothesis:'全职投入能最快看出项目能不能成。',mechanism:'毕业后以创业准备期在留或经营管理在留全职做项目，用现有资金撑到第一笔收入。',resources:'现有项目成果、可动用的资金、在留资格。',tradeoff:'速度最快，但收入和在留风险最大，最难回头。',premise:'毕业后有可以合法全职创业的在留资格，且资金能撑过没有收入的阶段。'},
 {k:'incub',dim:D.startup,title:'在大学孵化器里继续做项目',hypothesis:'大学孵化器给在读和刚毕业的研究者提供空间和支援，可以降低创业成本。',mechanism:'申请本校孵化器，用孵化期验证项目，同时保留研究身份。',resources:'项目成果、导师或学校的支持。',tradeoff:'成本低、还能靠近研究；但孵化支援有期限，收入问题没有解决。',premise:'你的学校有孵化器，并接受毕业后的申请。'},
 {k:'side',dim:D.startup,title:'主业求稳，把创业项目转成副业',hypothesis:'先有稳定收入和在留，再用业余时间推进项目，风险最小。',mechanism:'找研究或自动化的正式工作，同时每周固定时间做项目。',resources:'每周 5–8 小时、雇主允许副业。',tradeoff:'风险最小，但项目进度慢，可能错过时机。',premise:'雇主的就业规则允许副业。'},
 {k:'seq1',dim:D.mix,title:'先做研究职 1–2 年，同时积累自动化客户',hypothesis:'研究职解决在留和收入，业余积累的自动化客户为以后创业打底。',mechanism:'先拿任期制研究职，同时用业余时间给一两家企业做小范围自动化。',resources:'研究职位、雇主允许副业、一两家愿意试做的企业。',tradeoff:'稳中有进；但两头都要时间，研究产出可能受影响。',premise:'研究职允许兼职或副业。'},
 {k:'seq2',dim:D.mix,title:'先靠自动化受托积累现金流，再把可复用部分做成产品',hypothesis:'受托项目带来现金和真实需求，可复用的部分就是以后的产品。',mechanism:'从朋友公司的试做开始，接两三家同类企业的项目，把重复出现的功能做成产品。',resources:'试做成果、可以合法接受报酬的在留资格、两三家同类客户。',tradeoff:'需求最真实；但容易陷入定制，产品化要靠刻意取舍。',premise:'同类企业的需求有足够的共性，在留资格允许有偿受托。'},
 {k:'lab',dim:D.mix,title:'找研究仪器或实验自动化的岗位',hypothesis:'研究和自动化都会的人，适合做实验室自动化、研究仪器软件这类交叉岗位。',mechanism:'应聘仪器厂商或研究机构的实验自动化岗位。',resources:'研究背景、自动化经验。',tradeoff:'两种经历都用得上；岗位数量少，地点可能受限。',premise:'有在招这类交叉岗位的机构。'},
];
const byTitle=t=>R.find(r=>String(t??'').startsWith(r.title));
const SAME='（换个说法）';

// ——— the synthetic web: every page is marked 合成资料 ———————————————————————————————
const P={
 a:{url:'https://research-posts.example.org/notice',title:'合成资料：机构A 研究职位公募说明',date:'2026-04-01',body:'合成资料（演示用，不是真实机构）。机构A 研究职位公募说明（2026-04-01 更新）。大学和公共研究机构的研究职位以公开招聘为主，招聘信息统一在机构A 的公募平台发布，任期制职位的任期通常为 3 到 5 年。应聘材料一般包括研究计划、发表目录和推荐信。'},
 a2:{url:'https://news-one.example.org/2026/research-jobs',title:'合成资料：新闻一 转载机构A 说明',date:'2026-04-03',body:'合成资料（演示用）。新闻一 2026-04-03 报道：据机构A 发布的说明，大学和公共研究机构的研究职位以公开招聘为主，招聘信息统一在机构A 的公募平台发布，任期制职位的任期通常为 3 到 5 年。原文见 https://research-posts.example.org/notice 。'},
 a3:{url:'https://blog-two.example.org/research-careers',title:'合成资料：博客二 转载机构A 说明',date:'2026-04-10',body:'合成资料（演示用）。博客二 2026-04-10：转载自机构A。大学和公共研究机构的研究职位以公开招聘为主，招聘信息统一在机构A 的公募平台发布，任期制职位的任期通常为 3 到 5 年。'},
 b:{url:'https://immigration-b.example.org/graduate-startup',title:'合成资料：机构B（日本）毕业生创业准备期说明',date:'2026-01-15',body:'合成资料（演示用，不是真实制度）。机构B 说明（适用地区：日本，2026-01-15）。在本国大学取得学位的外国留学生，毕业后可以申请最长 1 年的创业准备期在留，期间需要提交事业计划并定期报告进展。'},
 bOld:{url:'https://old-guide.example.org/2019/startup-stay',title:'合成资料：2019 年旧指南',date:'2019-03-01',body:'合成资料（演示用）。2019-03-01 发布的旧指南：留学生毕业后的创业准备期最长 6 个月，逾期须变更在留资格或离境。'},
 bOther:{url:'https://ministry-d.example.org/foreign-graduates',title:'合成资料：D 国留学生毕业后规定',date:'2025-07-01',body:'合成资料（演示用）。D 国 2025-07-01 规定（适用地区：D 国，不是日本）：留学生毕业后不得在 D 国境内开办企业，须先离境再申请创业签证。'},
 c:{url:'https://corp-lab.example.org/phd-hiring',title:'合成资料：某企业研究所博士招聘',date:'2026-09-01',body:'合成资料（演示用）。某企业研究所 2026-09-01 招聘：研究职（博士人才），要求博士学位或同等研究经历，具备商务日语沟通能力，研究方向需与本所的材料和制造课题相关。'},
 d:{url:'https://dx-survey.example.org/sme-automation',title:'合成资料：中小企业业务自动化调查',date:'2026-06-10',body:'合成资料（演示用）。2026-06-10 中小企业业务自动化调查：在制造和物流企业里，业务自动化项目最常见的失败原因是没有明确的验收人和验收标准；先定验收人再开始的项目，按期完成的比例明显更高。'},
 e:{url:'https://incubator-e.example.org/university-startups',title:'合成资料：某大学孵化器申请条件',date:'2026-05-20',body:'合成资料（演示用）。某大学孵化器 2026-05-20 公告：本校在读研究生和毕业 2 年内的研究者可以申请孵化空间和最长 2 年的项目支援，每年 4 月和 10 月受理。'},
 f:{url:'https://dx-jobs.example.org/automation-engineer',title:'合成资料：制造企业业务自动化岗位招聘',date:'2026-08-15',body:'合成资料（演示用）。2026-08-15 招聘：制造企业业务自动化工程师，负责入库、在库和销售流程的数据整理与自动化，欢迎博士和中途转职者，要求商务日语。'},
};
const html=p=>`<html><head><title>${p.title}</title></head><body><h1>${p.title}</h1><p>${p.body}</p></body></html>`;
export async function fetchPage(url){
 const p=Object.values(P).find(x=>x.url===String(url));
 if(!p)return new Response('not found',{status:404,headers:{'content-type':'text/plain'}});
 return new Response(html(p),{status:200,headers:{'content-type':'text/html; charset=utf-8'}});
}
// which pages a public query finds (by a key word in the query)
const HITS=[[/公开招聘|任期制|研究职位/,['a','a2','a3']],[/创业准备|创业.*在留|在留.*创业/,['b','bOld','bOther']],[/企业研究所|研究职/,['c']],[/验收|自动化项目/,['d']],[/孵化/,['e']],[/自动化岗位|自动化工程/,['f']]];
export async function search(_c,q){
 const hit=HITS.find(([re])=>re.test(String(q.query)));
 return(hit?hit[1]:[]).map(k=>({url:P[k].url,title:P[k].title,snippet:''}));
}

// which pages are about which claim (by the claim's opening words)
const EXPECT={'大学和公共研究机构的研究职位':['a','a2','a3'],'日本企业研究所会单独招聘':['c'],'制造企业在招业务自动化工程师':['f'],'业务自动化项目最常失败':['d'],
 '日本大学毕业的留学生可以申请':['b','bOld','bOther'],'大学孵化器接受':['e']};
// ——— public and private checks per route ——————————————————————————————————————————
const Q={
 acad:[{text:'大学和公共研究机构的研究职位以公开招聘为主，任期通常 3–5 年',conditions:'日本',query:'日本 大学 研究职位 公开招聘 任期制',check:'public'}],
 corp:[{text:'日本企业研究所会单独招聘博士研究职',conditions:'日本',query:'企业研究所 博士 研究职 招聘',check:'public'}],
 dxjob:[{text:'制造企业在招业务自动化工程师，接受博士和中途转职者',conditions:'日本',query:'制造企业 业务自动化岗位 博士',check:'public'}],
 pilot:[{text:'业务自动化项目最常失败在没有明确的验收人和验收标准',conditions:'日本中小企业',query:'中小企业 业务自动化项目 验收人',check:'public'},
  {text:'朋友公司愿意为试做指定验收人和验收标准',conditions:'朋友公司',query:'',check:'private'}],
 sier:[{text:'系统集成公司接受没有业界经验的博士做自动化岗位',conditions:'日本',query:'系统集成 自动化岗位 博士 未经验',check:'public'}],
 full:[{text:'日本大学毕业的留学生可以申请最长 1 年的创业准备期在留',conditions:'日本，2026 年现行制度',query:'留学生 毕业 创业准备 在留 期间',check:'public'}],
 incub:[{text:'大学孵化器接受在读和毕业 2 年内的研究者申请',conditions:'本校',query:'大学 孵化器 毕业 研究者 申请条件',check:'public'}],
 side:[{text:'研究或企业正式岗位的就业规则允许副业',conditions:'目标雇主',query:'',check:'private'}],
 seq1:[{text:'任期制研究职允许兼职或副业',conditions:'目标机构',query:'',check:'private'}],
 seq2:[{text:'同类中小企业对入库和在库核对的自动化需求有共性',conditions:'日本中小制造和物流企业',query:'中小企业 业务自动化项目 验收人 需求',check:'public'}],
 lab:[{text:'研究机构和仪器厂商在招实验自动化岗位',conditions:'日本',query:'实验自动化 岗位 招聘',check:'public'}],
};

// ——— route write-ups ————————————————————————————————————————————————————————————
const PLAN={
 acad:{summary:'按公募投任期制研究职位，继续研究，在留和收入有着落。',why:'你说毕业后在“研究岗”里考虑，这是最直接的研究路线。',cost:[0,30000],hours:[5,8],months:[3,9],rev:'easy',entry:['博士学位（毕业前可按预定毕业申请）','研究领域有在招的公募职位'],
  conds:[{text:'正在日本读博，有博士学位预定',status:'met',basis:'s1'},{text:'研究职位以公开招聘为主，有固定的发布渠道',status:'met',basis:'c0'},{text:'你的领域今年有在招的任期制职位',status:'to_check',basis:null},{text:'任期 3–5 年，到期后要再找',status:'blocked',basis:'c0'}],
  fv:{action:'在公募平台按你的领域筛出近 6 个月的招聘，列出 5 条，记下截止日、任期和要求',why:'先知道这条路今年有没有门，有几扇门',inputs:['公募平台账号','研究领域关键词'],artifact:'一页招聘清单（5 条）',done_when:'清单里每条都有截止日、任期和资格要求',exit_when:'近 6 个月少于 2 条相关招聘：把研究岗降为备选',minutes:90,cost:'不花钱'},
  risks:['任期到期后要重新找','创业项目时间被挤压'],unknowns:['你的领域今年的招聘数量'],fail:['近 6 个月相关招聘少于 2 条'],fallback:'转企业研究所研究职或研究和自动化交叉岗位'},
 corp:{summary:'应聘企业研究所的博士研究职，收入和在留稳定。',why:'你在“研究岗”里考虑，企业研究所也属于研究岗，而且更稳定。',cost:[0,20000],hours:[4,6],months:[4,8],rev:'partial',entry:['博士学位','商务日语'],
  conds:[{text:'有博士学位预定',status:'met',basis:'s1'},{text:'企业研究所单独招聘博士研究职',status:'met',basis:'c0'},{text:'研究方向和企业课题相关',status:'to_check',basis:null},{text:'商务日语水平够用',status:'to_check',basis:null}],
  fv:{action:'找 3 家你领域相关的企业研究所招聘页，对照你的研究写一段“我能做什么”',why:'看你的研究和企业课题有多近',inputs:['3 个招聘页','研究概要'],artifact:'3 段对照说明',done_when:'每家都写清相关和不相关的地方',exit_when:'3 家都对不上：这条降为备选',minutes:120,cost:'不花钱'},
  risks:['研究方向要服从企业','可能不允许副业'],unknowns:['目标企业是否允许副业'],fail:['3 家都对不上你的研究'],fallback:'任期制研究职位'},
 dxjob:{summary:'入职企业做业务自动化，收入、在留最稳，用上你做过的自动化。',why:'你说在“日本企业自动化”里考虑，这是最稳的做法。',cost:[0,10000],hours:[5,8],months:[2,6],rev:'partial',entry:['可展示的自动化小样','商务日语'],
  conds:[{text:'做过业务自动化（你提到的方向之一）',status:'to_check',basis:null},{text:'有企业在招接受博士的自动化岗位',status:'met',basis:'c0'},{text:'有可以给面试官看的自动化小样',status:'to_check',basis:null}],
  fv:{action:'把做过的自动化整理成一份 2 页的小样说明（做了什么、省了多少时间），投 2 个岗位',why:'看市场认不认你的自动化经历',inputs:['做过的自动化','2 个招聘'],artifact:'2 页小样说明和 2 份投递',done_when:'2 份投递发出，并记下回复',exit_when:'4 周内没有回复：先补小样再投',minutes:180,cost:'不花钱'},
  risks:['研究基本停下','副业受限'],unknowns:['做过的自动化能不能拿出来展示'],fail:['4 周内投递没有任何回复'],fallback:'系统集成或咨询公司的自动化岗位'},
 pilot:{summary:'把帮朋友做的自动化变成一次有范围、有验收人的试做，看它是不是一门生意。',why:'你在“日本企业自动化”和“继续创业”之间犹豫，这一步两边都用得上，而且花得最少。',cost:[0,20000],hours:[6,10],months:[1,3],rev:'easy',entry:['朋友公司愿意指定验收人','能用的脱敏数据'],
  conds:[{text:'自动化项目要先定验收人和验收标准',status:'met',basis:'c0'},{text:'朋友公司愿意为试做指定验收人和标准',status:'to_check',basis:'c1'},{text:'在读期间做有偿试做是否在在留资格允许的范围内',status:'to_check',basis:null}],
  fv:{action:'问朋友公司三件事：试做由谁验收、按什么标准算通过、能给哪些脱敏数据；请对方书面回复',why:'有没有验收人，决定这是一门生意还是帮忙',inputs:['朋友公司的联系人','一页试做范围草稿'],artifact:'对方的书面回复（邮件即可）',done_when:'对方书面写明验收人、验收标准和可用数据',exit_when:'两周内对方说不出谁来验收：这条先当作帮忙，不当作生意',minutes:60,cost:'不花钱'},
  risks:['过度定制','在读期间收入受在留资格限制'],unknowns:['对方的预算','在留资格允许的活动范围'],fail:['两周内说不出谁来验收'],fallback:'入职企业做业务自动化'},
 sier:{summary:'加入系统集成或咨询公司做自动化。',why:'也属于“日本企业自动化”，接触面更广。',cost:[0,10000],hours:[4,6],months:[2,6],rev:'partial',entry:['编程能力','商务日语'],
  conds:[{text:'系统集成公司接受没有业界经验的博士',status:'to_check',basis:'c0'},{text:'会编程',status:'to_check',basis:null}],
  fv:{action:'看 3 家系统集成公司的招聘要求，标出你缺的经验',why:'先看门槛',inputs:['3 个招聘页'],artifact:'差距清单',done_when:'3 家的要求都对照过',exit_when:'都要求 3 年以上业界经验：降为备选',minutes:60,cost:'不花钱'},
  risks:['自己的产品难以推进'],unknowns:['是否接受无业界经验'],fail:['都要求业界经验'],fallback:'入职企业做业务自动化'},
 full:{summary:'毕业后全职做创业项目。',why:'你说在“继续创业”里考虑，这是最快看出结果的做法。',cost:[500000,1500000],hours:[40,50],months:[6,12],rev:'hard',entry:['毕业后能合法全职创业的在留资格','撑过没有收入阶段的资金'],
  conds:[{text:'日本大学毕业的留学生可以申请最长 1 年的创业准备期在留',status:'met',basis:'c0'},{text:'项目已经有付费用户或书面意向',status:'to_check',basis:null},{text:'资金能撑过没有收入的阶段',status:'to_check',basis:null}],
  fv:{action:'去学校留学生窗口问清：毕业后申请创业准备期要交哪些材料、什么时候申请',why:'在留资格是全职创业的门槛',inputs:['学生证','项目概要'],artifact:'一页申请材料清单和时间表',done_when:'清单写明材料、时间和审核要点',exit_when:'条件你目前达不到：先选副业或孵化器路线',minutes:60,cost:'不花钱'},
  risks:['收入和在留风险最大'],unknowns:['资金能撑多久','项目有没有付费用户'],fail:['申请条件达不到'],fallback:'在大学孵化器里继续做项目'},
 incub:{summary:'在大学孵化器里继续做项目，成本低、还能靠近研究。',why:'你说在“继续创业”里考虑，这是成本最低的做法。',cost:[0,50000],hours:[10,20],months:[6,24],rev:'easy',entry:['学校有孵化器','在读或毕业 2 年内'],
  conds:[{text:'正在日本读博',status:'met',basis:'s1'},{text:'孵化器接受在读和毕业 2 年内的研究者',status:'met',basis:'c0'},{text:'你的学校有孵化器',status:'to_check',basis:null}],
  fv:{action:'查本校有没有孵化器，下一次受理是什么时候，要交什么',why:'先看有没有这扇门',inputs:['学校网站'],artifact:'受理时间和材料清单',done_when:'写清下一次受理时间和材料',exit_when:'学校没有孵化器：看地区的创业支援',minutes:45,cost:'不花钱'},
  risks:['收入问题没有解决','支援有期限'],unknowns:['学校有没有孵化器'],fail:['学校没有孵化器'],fallback:'主业求稳，把项目转成副业'},
 side:{summary:'先找稳定工作，把创业项目转成副业。',why:'三条都想保留时，这是风险最小的组合。',cost:[0,10000],hours:[5,8],months:[6,18],rev:'easy',entry:['雇主允许副业'],
  conds:[{text:'雇主的就业规则允许副业',status:'to_check',basis:'c0'},{text:'每周能稳定拿出 5–8 小时',status:'to_check',basis:null}],
  fv:{action:'应聘时请对方给就业规则里关于副业的条款',why:'副业规定决定这条能不能走',inputs:['应聘中的企业'],artifact:'副业条款原文',done_when:'拿到条款原文',exit_when:'不允许副业：项目改为暂缓并冻结已有成果',minutes:30,cost:'不花钱'},
  risks:['项目进度慢'],unknowns:['雇主是否允许副业'],fail:['不允许副业'],fallback:'暂缓项目，冻结已有成果'},
 seq1:{summary:'先做研究职 1–2 年，同时积累一两家自动化客户。',why:'你在三条之间犹豫，这是把研究和自动化先后排开的做法。',cost:[0,30000],hours:[5,10],months:[12,24],rev:'partial',entry:['研究职允许副业'],
  conds:[{text:'研究职位有公开招聘',status:'met',basis:null},{text:'任期制研究职允许兼职或副业',status:'to_check',basis:'c0'}],
  fv:{action:'在投研究职时问清兼职和副业的规定',why:'决定能不能同时积累客户',inputs:['招聘说明'],artifact:'规定原文',done_when:'拿到规定原文',exit_when:'不允许：自动化只做无偿的研究合作',minutes:30,cost:'不花钱'},
  risks:['研究产出受影响'],unknowns:['副业规定'],fail:['不允许副业'],fallback:'只做研究职'},
 seq2:{summary:'先靠自动化受托积累现金和真实需求，再把重复的部分做成产品。',why:'你做过自动化，也想继续创业，这是把两者接起来的做法。',cost:[0,50000],hours:[10,20],months:[6,18],rev:'partial',entry:['可以合法接受报酬的在留资格','两三家同类客户'],
  conds:[{text:'同类中小企业对入库和在库核对的自动化需求有共性',status:'to_check',basis:'c0'},{text:'在留资格允许有偿受托',status:'to_check',basis:null},{text:'朋友公司的试做已验收',status:'to_check',basis:null}],
  fv:{action:'等朋友公司的试做有结果，再问两家同类企业有没有同样的需求',why:'先有一次真实验收，再谈第二家',inputs:['试做结果'],artifact:'两家企业的需求记录',done_when:'两家都记下了需求和预算范围',exit_when:'两家都没有同样需求：不做产品化',minutes:120,cost:'不花钱'},
  risks:['陷入定制'],unknowns:['需求共性'],fail:['没有第二家同样需求'],fallback:'入职企业做业务自动化'},
 lab:{summary:'找研究仪器或实验自动化的交叉岗位，研究和自动化都用得上。',why:'你同时有研究和自动化经历，这类岗位两种都用得上。',cost:[0,10000],hours:[4,6],months:[3,9],rev:'easy',entry:['研究背景','自动化经验'],
  conds:[{text:'正在日本读博',status:'met',basis:'s1'},{text:'有机构在招实验自动化岗位',status:'to_check',basis:'c0'}],
  fv:{action:'搜 5 条实验自动化或研究仪器软件的招聘，记下地点和要求',why:'岗位少，先看数量',inputs:['招聘网站'],artifact:'5 条招聘清单',done_when:'5 条都记下地点和要求',exit_when:'找不到 2 条以上：降为备选',minutes:60,cost:'不花钱'},
  risks:['岗位少'],unknowns:['岗位数量'],fail:['相关岗位少于 2 条'],fallback:'企业研究所研究职'},
};
const curr=c=>c||'JPY';
function planFor(b,input){
 const r=byTitle(b.title)??R[0],p=PLAN[r.k];if(!p)return null;
 // conditions point at the facts and claims the model was given: s1 = the person's own words, c0/c1 = this route's claims
 const facts=input.facts??[];const own=facts.find(f=>/日本读博|读博/.test(f.text))?.id??'s1';
 const claimIds=(b.evidence??[]).filter(e=>!e.gate).map(e=>e.claim_id).filter(Boolean);
 const basis=x=>x==='s1'?own:x==='c0'?(claimIds[0]??null):x==='c1'?(claimIds[1]??null):x;
 return{branch_id:b.id,title:r.title,summary:p.summary,why_fits:p.why,premises:[r.premise],
  needs:{cost_min:p.cost[0],cost_max:p.cost[1],currency:curr(input.currency),weekly_hours_min:p.hours[0],weekly_hours_max:p.hours[1],earliest_done:null,income_min:null,income_max:null,income_per:'month',requires:[],tags:[],reversibility:p.rev,months_min:p.months[0],months_max:p.months[1]},
  entry_conditions:p.entry,dependencies:[],risks:p.risks,counterexamples:[],unknowns:p.unknowns,failure_conditions:p.fail,first_validation:p.fv,fallback:p.fallback,
  conditions:p.conds.map(x=>({text:x.text,kind:x.status==='blocked'?'obstacle':'need',status:x.status,basis_id:x.basis?basis(x.basis):null}))};
}

/** The synthetic model: a Responses-API-shaped reply for each named step. */
export function makeCaller(log=[]){
 return async body=>{
  const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);log.push(name);
  const out=(()=>{switch(name){
   case 'explore_understand':return{title:'【合成模型】日本读博毕业后的三条路',
    items:[{text:'正在日本读博',kind:'fact',source_type:'user',quote:'我在日本读博',material_id:null,important:true},
     {text:'毕业后在研究岗、日本企业自动化和继续创业之间犹豫',kind:'self_judgment',source_type:'user',quote:'毕业后在研究岗、日本企业自动化和继续创业之间犹豫',material_id:null,important:true},
     {text:'“继续创业”说明手上已经有一个在做的项目',kind:'inference',source_type:'none',quote:null,material_id:null,important:true},
     {text:'做过或接触过企业的业务自动化',kind:'inference',source_type:'none',quote:null,material_id:null,important:false},
     {text:'毕业时间、收入底线、项目进展都没有说',kind:'unknown',source_type:'none',quote:null,material_id:null,important:true}],
    decide:'毕业后先走哪条路，或者怎样把三条路排先后、组合起来',hard_constraints:[],compare:['收入和在留是否稳定','能不能保留研究积累','创业项目能不能继续','需要投入多少、能不能回头'],
    missing:[{text:'毕业后多久之内必须有稳定收入？',critical:true,why:'决定全职创业和没有收入的试做能不能排在前面',assumption:null},
     {text:'毕业后的在留资格打算怎样衔接？',critical:true,why:'决定创业和有偿受托在法律上能不能做',assumption:null},
     {text:'创业项目现在到了哪一步（有没有付费用户）？',critical:false,why:'影响创业路线的优先程度',assumption:'先按还没有付费用户处理'}],
    constraint_suggestions:[{kind:'income_floor',label:'每月收入至少 25 万日元',amount:250000,currency:'JPY',hours:null,date:null,per:'month',requirement:null,tag:null}]};
   case 'explore_dimensions':return{goal_hypotheses:[{goal:'继续做研究',values:'研究积累、学术身份',would_mean:'优先研究职位'},{goal:'稳定收入和在留',values:'安全感',would_mean:'优先正式工作'},{goal:'做出自己的产品',values:'自主',would_mean:'保留创业项目'}],
    dimensions:[{name:D.research,why:'你提到的第一条方向'},{name:D.auto,why:'你提到的第二条方向'},{name:D.startup,why:'你提到的第三条方向'},{name:D.mix,why:'三条不一定只能选一条，可以排先后'}],
    probes:[{action:'问朋友公司：试做由谁验收、按什么标准',reversible:true,cost:'一次沟通',tells_apart:[1,2]},{action:'问学校留学生窗口：毕业后在留怎样衔接',reversible:true,cost:'一次咨询',tells_apart:[0,1,2]}]};
   case 'explore_branches':{
    const focus=input.focus??[];const known=new Set((input.existing_titles??[]).map(String));
    const fresh=R.filter(r=>focus.includes(r.dim)&&!known.has(r.title));
    const copies=R.filter(r=>focus.includes(r.dim)).slice(0,3).map(r=>({...r,title:r.title+SAME}));
    const list=(fresh.length&&Number(input.batch)<=2?fresh:copies).slice(0,input.count);
    return{branches:list.map(r=>({title:r.title,hypothesis:r.hypothesis,mechanism:r.mechanism,key_resources:r.resources,tradeoff:r.tradeoff,premise:r.premise,dimension:r.dim,questions:['这条路线最需要先确认什么？']}))};
   }
   case 'explore_screen':return{results:input.branches.map(b=>{const r=byTitle(b.title);
    return r?.k==='abroad'?{branch_id:b.id,verdict:'out',fit:0,reason:'要离开日本，和你说的三条方向都不直接相关。'}:{branch_id:b.id,verdict:'keep',fit:['pilot','acad','dxjob','seq2'].includes(r?.k)?3:2,reason:'和你说的方向直接相关。'};})};
   case 'explore_queries':return{items:input.branches.map(b=>({branch_id:b.id,claims:(Q[byTitle(b.title)?.k]??[]).map(x=>({...x}))}))};
   case 'explore_verify':return{results:input.claims.flatMap(cl=>cl.pages.map(pg=>{
    const p=Object.values(P).find(x=>x.url===pg.url);const k=Object.keys(P).find(x=>P[x]===p);
    const ex={a:'大学和公共研究机构的研究职位以公开招聘为主',a2:'大学和公共研究机构的研究职位以公开招聘为主',a3:'大学和公共研究机构的研究职位以公开招聘为主',b:'毕业后可以申请最长 1 年的创业准备期在留',bOld:'留学生毕业后的创业准备期最长 6 个月',bOther:'留学生毕业后不得在 D 国境内开办企业，须先离境再申请创业签证',c:'研究职（博士人才），要求博士学位或同等研究经历',d:'业务自动化项目最常见的失败原因是没有明确的验收人和验收标准',e:'本校在读研究生和毕业 2 年内的研究者可以申请孵化空间',f:'负责入库、在库和销售流程的数据整理与自动化，欢迎博士和中途转职者'}[k];
    const about=Object.entries(EXPECT).find(([head])=>String(cl.claim).startsWith(head))?.[1]??[];
    const verdict=!about.includes(k)?'unknown':k==='bOld'||k==='bOther'?'contradicts':ex?'supports':'unknown';
    return{evidence_id:pg.evidence_id,verdict,directness:'direct',boundary:k==='bOther'?'适用地区：D 国（不是日本）':k==='bOld'?'2019 年的旧指南':'适用地区：日本',date:p?.date??null,excerpt:about.includes(k)?(ex??null):null,reprint_of:k==='a2'||k==='a3'?P.a.url:null,
     applies:k==='bOther'?'other_region':'yes',page_scope:k==='bOther'?'D 国':k==='bOld'?'2019-03-01 发布的旧指南':'日本'};}))};
   case 'explore_diagnose':{
    const cl=id=>input.claims.find(x=>x.text.startsWith(id))?.id;
    const route=k=>(input.routes??[]).find(r=>byTitle(r.title)?.k===k)?.id;
    return{main:'现在最影响判断的，不是三条路哪条更好，而是两件还不知道的事：朋友公司愿不愿意让你做一次有验收人的试做，以及毕业后的在留资格怎样衔接。前者决定自动化是一门生意还是帮忙，后者决定创业和有偿受托能不能做。',
     bottlenecks:[
      {text:'不知道朋友公司的自动化需求有没有明确的验收人和标准',type:'information',status:'must',explanations:['还没有和对方谈过范围和验收','对方自己也没想好谁来验收'],test:'请对方书面写明验收人、标准和可用数据',changes:'自动化是当作生意（先试做、再报价）还是先入职企业',basis_claim_ids:[cl('业务自动化项目最常失败'),cl('朋友公司愿意')].filter(Boolean)},
      {text:'毕业后的在留资格怎样衔接还没有确认',type:'external_gate',status:'must',explanations:['还没去学校窗口问','不知道创业准备期的申请条件'],test:'去学校留学生窗口问清毕业后的选项和时间',changes:'全职创业和有偿受托能不能排在前面',basis_claim_ids:[cl('日本大学毕业的留学生')].filter(Boolean)},
      {text:'研究职的任期和创业项目可能抢时间',type:'resource_conflict',status:'optional',explanations:['任期制职位要出成果','副业规定不清楚'],test:'看目标职位的副业规定',changes:'能不能先研究职、再接自动化',basis_claim_ids:[]}],
     cases:input.cases_allowed?[{evidence_ids:[(input.sources??[]).find(s=>/验收人/.test(s.excerpt??''))?.evidence_id].filter(Boolean),episode:'中小企业的业务自动化项目：先定验收人再开始',conditions:['制造和物流企业','业务自动化项目'],actions:['开始前指定验收人和验收标准'],result:'调查说先定验收人的项目按期完成的比例更高',causal_limits:['这是一份调查的概括，不是对照实验','“按期完成”不等于有偿续约'],transferable_if:['朋友公司也是制造或物流企业'],unknowns:['调查的样本数']}]:[],
     verify_first:{unknown:'朋友公司愿不愿意让你做一次有验收人、有标准的自动化试做',why_first:'它同时影响自动化和创业两条路，只要一次沟通就能知道，不花钱，也不用等毕业。',action:'给朋友公司发一页试做范围草稿，请对方书面回复三件事：谁来验收、按什么标准算通过、能给哪些脱敏数据。',
      steps:['写一页范围草稿：只做一个流程（例如入库单核对）','发给对方，请对方书面回复（邮件即可）','把回复记成一条回执'],minutes:60,cost:'不花钱',deadline_days:14,
      outcomes:[{if:'对方书面写明验收人、标准和数据范围',then:'“先给朋友公司做试做”可以开始；“先靠受托积累现金流”的前提也成立了一半。',route_ids:[route('pilot'),route('seq2')].filter(Boolean),effect:'up'},
       {if:'两周内对方说不出谁来验收',then:'把这件事当作帮忙，不当作生意；自动化方向先走“入职企业做业务自动化”。',route_ids:[route('pilot'),route('dxjob')].filter(Boolean),effect:'down'}]}};
   }
   case 'explore_plans':return{plans:input.branches.map(b=>planFor(b,input)).filter(Boolean)};
   case 'explore_review':return{decisions:input.candidates.map(x=>{const r=byTitle(x.title);
    if(r?.k==='sier'){const into=input.candidates.find(y=>byTitle(y.title)?.k==='dxjob');if(into)return{branch_id:x.id,action:'merge',into:into.id,reason:'第一步和取舍都和“入职企业做业务自动化”相同：都是先投企业的自动化岗位。'};}
    return{branch_id:x.id,action:'keep',into:null,reason:'和其他路线的做法不同，保留比较。'};}),conflicts:[]};
  }throw new Error('synthetic model: unexpected step '+name);})();
  return{status:'completed',model:'synthetic-test-model',usage:{input_tokens:900,output_tokens:600,total_tokens:1500},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(out)}]}]};
 };
}
