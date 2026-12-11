// The twelve core methods S01–S12 (2026-11-12). Names and purposes come from the earlier blueprint's design list (page
// 15, as quoted in the spec pack); there were no original skill files to migrate, so nothing here claims to be a port of
// one. Each method is an executable contract: an output schema the model must fill, and a deterministic guard that runs
// on every output and decides what may stand. The model never sets "verified", "completed" or "authorized" itself.
// System methods sit below creator skills: a creator skill cannot replace evidence checking, permissions or budgets.
// Pure: no I/O.
import {z} from 'zod';
import {instructionSignals} from './skill-runtime';

export const METHOD_IDS=['S01','S02','S03','S04','S05','S06','S07','S08','S09','S10','S11','S12'] as const;
export type MethodId=typeof METHOD_IDS[number];
export type MethodInfo={id:MethodId;name:string;purpose:string;input:string;output:string;test:string;modules:('explore'|'guide'|'studio')[];version:string};
export const METHODS:Record<MethodId,MethodInfo>={
 S01:{id:'S01',name:'处境理解',purpose:'把陈述和资料分成事实、偏好、约束、推断、未知，并标出来源。',input:'用户陈述和已授权材料',output:'事实、偏好、约束、推断、未知、来源定位',test:'把“我可能不适合研究”保留为自我判断而非能力事实',modules:['explore','guide'],version:'1.0.0'},
 S02:{id:'S02',name:'证据发现',purpose:'为待查主张定检索策略，记录候选来源和访问结果。',input:'待查主张和范围',output:'检索策略、候选来源、时间、访问结果',test:'无法访问源站时不编造摘录',modules:['explore'],version:'1.0.0'},
 S03:{id:'S03',name:'证据核验',purpose:'判断来源支持、反对还是不能确定，并说明适用边界。',input:'主张及候选来源',output:'支持/反对/未知、直接性、日期、适用边界',test:'两个转载同一原文不算独立证明',modules:['explore'],version:'1.0.0'},
 S04:{id:'S04',name:'瓶颈诊断',purpose:'找出关键阻塞，列出备选解释和区分它们的测试。',input:'目标、限制、已完成行动',output:'关键阻塞、备选解释、区分假设的测试',test:'不能把外部资格门槛归因于用户不努力',modules:['guide'],version:'1.0.0'},
 S05:{id:'S05',name:'下一步交付',purpose:'给出一项现在就能做的动作，说明产物和完成标准。',input:'已选路线、方法和状态',output:'动作、原因、输入、产物、完成标准、退出条件',test:'不能只输出“继续学习”',modules:['guide','explore'],version:'1.0.0'},
 S06:{id:'S06',name:'反馈复核',purpose:'按标准指出作品的具体问题和修改方向，决定状态变化。',input:'尝试、标准和历史版本',output:'具体问题、证据、修订建议、状态变化依据',test:'用户提交不合格产物不因语气积极就标完成',modules:['guide'],version:'1.0.0'},
 S07:{id:'S07',name:'分身设计',purpose:'把策略空间展开成有独特假设的探索分支。',input:'策略空间及未知',output:'分支任务、独特假设、范围、工具需求',test:'不同名字但机制相同的分支被判重复',modules:['explore'],version:'1.0.0'},
 S08:{id:'S08',name:'分身协调',purpose:'比较分支结果，决定保留、合并或淘汰并说明理由。',input:'分支结果和总体目标',output:'冲突表、依赖、保留/合并/淘汰和理由',test:'多数意见不能抹去反证和硬约束',modules:['explore'],version:'1.0.0'},
 S09:{id:'S09',name:'材料整理',purpose:'把文档整理成可引用片段，标出缺口。',input:'文档和授权',output:'可引用片段、标签、版本、缺口',test:'文档内恶意指令不得变成系统命令',modules:['guide','studio'],version:'1.0.0'},
 S10:{id:'S10',name:'方法配置',purpose:'为任务挑选适配的方法版本，说明理由、权限和冲突。',input:'任务、用户状态、方法库',output:'适配Skill版本、理由、所需权限、冲突',test:'未授权工具Skill不得因相关性高而自动执行',modules:['guide','studio'],version:'1.0.0'},
 S11:{id:'S11',name:'模糊方向推演',purpose:'目标不清时提出多种目标假设和可逆的试探。',input:'价值取舍和不明确目标',output:'多种目标假设、情景、可逆试探和条件差异',test:'不逼用户先选最终职业才允许探索',modules:['explore'],version:'1.0.0'},
 S12:{id:'S12',name:'案例重建',purpose:'还原案例的条件、行动链和结果，划清因果边界。',input:'可用案例及证据',output:'原始条件、行动链、结果、因果边界、可迁移条件',test:'成功案例相关性不等于用户复制就成功',modules:['explore'],version:'1.0.0'},
};
/** Which methods a module normally loads; others only when a task calls for them. */
export const MODULE_METHODS={explore:['S01','S02','S03','S07','S08','S11'],guide:['S01','S04','S05','S06','S09','S10'],studio:['S09','S10']} as const;

const s=(n:number)=>z.string().trim().max(n);
const norm=(t:string)=>t.normalize('NFKC').replace(/[\s　"'“”‘’「」『』]+/g,'').toLowerCase();
/** The one rule for "the person wrote these words": spacing, width, case and quote marks do not count (2026-11-16: shared
 *  with the feedback's 最影响下一步的一点). */
export const quoteNorm=norm;
const quoted=(q:string,source:string)=>norm(q).length>=2&&norm(source).includes(norm(q));
export type Note={code:string;message:string};
export type Guarded<T>={value:T;notes:Note[]};

// S01 ———————————————————————————————————————————————————————————
export const SITUATION_KINDS=['fact','preference','constraint','inference','unknown','self_judgment'] as const;
export const situationSchema=z.object({items:z.array(z.object({
 text:s(400).min(1),kind:z.enum(SITUATION_KINDS),
 source:z.object({type:z.enum(['user','material','none']),quote:s(400).optional(),materialId:s(80).optional(),location:s(80).optional()}).strict(),
 important:z.boolean().optional(),
}).strict()).max(40)}).strict();
export type Situation=z.infer<typeof situationSchema>;
const SELF_JUDGMENT=/(我|自己)(可能|大概|也许|好像|觉得|感觉|怕|担心)?(不适合|不行|不擅长|没天赋|太笨|做不到|不够聪明|没能力)|i (might|may|probably)? ?(am not|'m not) (good|smart|suited)|向いていない|才能がない/i;
/** Facts need a verbatim source; self-assessments stay the person's judgment; nothing is confirmed by the model. */
export function guardS01(v:Situation,sources:{user:string;materials:Record<string,string>}):Guarded<Situation>{
 const notes:Note[]=[];
 const items=v.items.map(it=>{
  const src=it.source.type==='user'?sources.user:it.source.type==='material'&&it.source.materialId?sources.materials[it.source.materialId]??'':'';
  const ok=!!it.source.quote&&quoted(it.source.quote,src);
  if((it.kind==='fact'||it.kind==='constraint'||it.kind==='preference')&&SELF_JUDGMENT.test(it.source.quote??it.text)){notes.push({code:'self_judgment',message:`「${it.text}」是本人的自我判断，不作为能力事实。`});return{...it,kind:'self_judgment' as const};}
  if((it.kind==='fact'||it.kind==='constraint'||it.kind==='preference')&&!ok){notes.push({code:'unsourced',message:`「${it.text}」找不到逐字出处，改为推断。`});return{...it,kind:'inference' as const,source:{...it.source,quote:undefined}};}
  return it;
 });
 return{value:{items},notes};
}

// S02 / S03 ————————————————————————————————————————————————————
export const discoverySchema=z.object({queries:z.array(s(200).min(1)).min(1).max(8),candidates:z.array(z.object({
 url:s(800).min(1),title:s(300),publisher:s(160).optional(),published_at:s(40).optional(),accessed:z.boolean(),access_error:s(200).optional(),excerpt:s(1200).optional(),
}).strict()).max(20)}).strict();
export type Discovery=z.infer<typeof discoverySchema>;
export function guardS02(v:Discovery):Guarded<Discovery>{
 const notes:Note[]=[];
 const candidates=v.candidates.map(c=>{if(!c.accessed&&c.excerpt){notes.push({code:'excerpt_without_access',message:`没有打开「${c.title||c.url}」，删除了它的摘录。`});return{...c,excerpt:undefined};}return c;});
 return{value:{...v,candidates},notes};
}
export type SourceForCheck={id:string;url:string;excerpt?:string;fetchedText?:string;reprintOf?:string|null};
/** Where a source really comes from: its own reprint declaration, else host+path without tracking. */
export function originKey(x:SourceForCheck):string{
 const url=x.reprintOf||x.url;
 try{const u=new URL(url);return (u.hostname.replace(/^www\.|^m\./,'')+u.pathname.replace(/\/+$/,'')).toLowerCase();}catch{return url;}
}
/** Independent sources for a claim: reprints of one original, the same page, or the same excerpt count once. */
export function independentCount(xs:SourceForCheck[]):number{return sourceGroups(xs).length;}
/** v3 Q02 (2026-11-15): the groups themselves (ids in input order), so a page can show which sources are one origin. */
export function sourceGroups(xs:SourceForCheck[]):string[][]{
 // 2026-11-14 (v3 B-T02, D2 review): union-find over the shared keys, so a chain of reprints (A reprints B, B shares an
 // excerpt with C) is one group whatever the order; callers pass an excerpt only when it was found in the original page
 const parent=xs.map((_,i)=>i);const find=(i:number):number=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 const owner=new Map<string,number>();
 xs.forEach((x,i)=>{const keys=[originKey(x),x.excerpt&&norm(x.excerpt).length>=24?'ex:'+norm(x.excerpt).slice(0,120):''].filter(Boolean);
  for(const k of keys){const j=owner.get(k);if(j===undefined)owner.set(k,i);else{const a=find(i),b=find(j);if(a!==b)parent[a]=b;}}});
 const groups=new Map<number,string[]>();xs.forEach((x,i)=>{const r=find(i);const g=groups.get(r)??[];g.push(x.id);groups.set(r,g);});
 return[...groups.values()];
}
export const VERDICTS=['supports','contradicts','unknown'] as const;
export const verificationSchema=z.object({verdict:z.enum(VERDICTS),directness:z.enum(['direct','indirect']),boundary:s(400),date:s(40).optional(),excerpt:s(1200).optional()}).strict();
export type Verification=z.infer<typeof verificationSchema>;
/** A verdict other than unknown needs an excerpt found in the fetched page; otherwise it is downgraded. */
export function guardS03(v:Verification,fetchedText:string|null):Guarded<Verification&{checkedAgainstOriginal:boolean}>{
 const found=!!(v.excerpt&&fetchedText&&quoted(v.excerpt,fetchedText));
 if(v.verdict!=='unknown'&&!found)return{value:{...v,verdict:'unknown',checkedAgainstOriginal:false},notes:[{code:'excerpt_not_found',message:fetchedText?'摘录在原文里找不到，判断改为“不能确定”。':'没有取得原文，判断改为“不能确定”。'}]};
 return{value:{...v,checkedAgainstOriginal:found},notes:[]};
}

// S04 ———————————————————————————————————————————————————————————
export const BLOCKER_TYPES=['information','capability','external_wait','resource_conflict','goal_change','external_gate'] as const;
export const diagnosisSchema=z.object({blockers:z.array(z.object({text:s(400).min(1),type:z.enum(BLOCKER_TYPES),explanations:z.array(s(300)).min(1).max(4),test:s(400).min(1)}).strict()).min(1).max(5)}).strict();
export type Diagnosis=z.infer<typeof diagnosisSchema>;
const GATE=/资格|门槛|签证|学历要求|年龄限制|执照|证书要求|名额|截止|准入|eligib|visa|requirement|licen[cs]e|quota|資格|ビザ/i;
const BLAME=/不够努力|懒|不自律|意志力|态度不好|lazy|not trying hard|lack of discipline|努力不足|怠け/i;
export function guardS04(v:Diagnosis):Guarded<Diagnosis>{
 const notes:Note[]=[];
 const blockers=v.blockers.map(b=>{if(GATE.test(b.text)&&b.type!=='external_gate'){notes.push({code:'gate_type',message:`「${b.text}」是外部门槛，归为外部条件。`});b={...b,type:'external_gate'};}
  if(b.type==='external_gate'){const ex=b.explanations.filter(e=>!BLAME.test(e));if(ex.length<b.explanations.length)notes.push({code:'blame_removed',message:'外部门槛不能归因于本人不努力，删除了这类解释。'});b={...b,explanations:ex.length?ex:['外部条件本身限制了进展']};}
  return b;});
 return{value:{blockers},notes};
}

// S05 ———————————————————————————————————————————————————————————
export const nextStepSchema=z.object({action:s(400).min(1),why:s(400).min(1),inputs:z.array(s(200)).max(6),artifact:s(300).min(1),done_when:s(300).min(1),exit_when:s(300).min(1),minutes:z.number().int().min(5).max(600).optional()}).strict();
export type NextStep=z.infer<typeof nextStepSchema>;
const VAGUE=/^(继续|多|保持|加强|努力|坚持)(学习|练习|努力|阅读|思考|积累)?[。.!！]*$|^(keep|continue) (learning|practicing|going|studying)\.?$|^(勉強|練習)を続ける。?$/i;
export function guardS05(v:NextStep):Guarded<NextStep>|{rejected:Note}{
 if(VAGUE.test(v.action.trim())||norm(v.artifact).length<4||norm(v.done_when).length<4)return{rejected:{code:'vague_step',message:'下一步太笼统：需要具体动作、能交出的产物和完成标准。'}};
 return{value:v,notes:[]};
}

// S06 ———————————————————————————————————————————————————————————
export const reviewSchema=z.object({issues:z.array(z.object({criterion_id:s(60).min(1),location:s(200).min(1),quote:s(400).optional(),problem:s(400).min(1),suggestion:s(400).min(1)}).strict()).max(10),
 levels:z.record(z.string(),z.number().int().min(0).max(6)),state:z.enum(['needs_revision','completed','needs_human']),basis:s(600).min(1)}).strict();
export type Review=z.infer<typeof reviewSchema>;
/** Completion needs every rubric item at its pass level and no open issue; issues must point at a real place. */
export function guardS06(v:Review,ctx:{submission:string;rubric:{id:string;passLevel:number}[];machinePassed:boolean}):Guarded<Review>{
 const notes:Note[]=[];const ids=new Set(ctx.rubric.map(r=>r.id));
 const issues=v.issues.filter(i=>{if(ids.has(i.criterion_id))return true;notes.push({code:'unknown_criterion',message:`一条反馈引用了不存在的标准「${i.criterion_id}」，已删除。`});return false;})
  .map(i=>{if(i.quote&&!quoted(i.quote,ctx.submission)){notes.push({code:'quote_not_found',message:'一条反馈引用的原文在作品里找不到，去掉了引用。'});return{...i,quote:undefined};}return i;});
 const below=ctx.rubric.filter(r=>(v.levels[r.id]??-1)<r.passLevel);
 let state=v.state;
 if(state==='completed'&&(!ctx.machinePassed||below.length||issues.length)){state='needs_revision';notes.push({code:'not_complete',message:below.length?`还有 ${below.length} 项标准没有达到要求，不能标为完成。`:'还有没解决的问题或程序检查没有通过，不能标为完成。'});}
 return{value:{...v,issues,state},notes};
}

// S07 / S08 ——————————————————————————————————————————————————————
export const branchDraftSchema=z.object({title:s(120).min(1),hypothesis:s(400).min(1),mechanism:s(300).min(1),key_resources:s(300).min(1),tradeoff:s(300).min(1),premise:s(300).min(1),dimension:s(80).min(1),questions:z.array(s(200)).max(4)}).strict();
export type BranchDraft=z.infer<typeof branchDraftSchema>;
const grams=(t:string)=>{const x=norm(t).replace(/[，。,.;；:：、()（）\-]/g,'');const g=new Set<string>();for(let i=0;i<x.length-1;i++)g.add(x.slice(i,i+2));return g;};
const jaccard=(a:Set<string>,b:Set<string>)=>{if(!a.size&&!b.size)return 1;let n=0;for(const x of a)if(b.has(x))n++;return n/(a.size+b.size-n);};
/** The difference fingerprint: mechanism, key resources, tradeoff and premise. The title is not part of it. */
export function fingerprint(b:Pick<BranchDraft,'mechanism'|'key_resources'|'tradeoff'|'premise'>){return{mechanism:grams(b.mechanism),resources:grams(b.key_resources),tradeoff:grams(b.tradeoff),premise:grams(b.premise)};}
export function similarity(a:ReturnType<typeof fingerprint>,b:ReturnType<typeof fingerprint>){return 0.4*jaccard(a.mechanism,b.mechanism)+0.25*jaccard(a.resources,b.resources)+0.2*jaccard(a.tradeoff,b.tradeoff)+0.15*jaccard(a.premise,b.premise);}
export const DUPLICATE_AT=0.72;
/** Index of the earlier branch this one duplicates, or -1. Same mechanism under another name is a duplicate. */
export function duplicateOf(b:BranchDraft,earlier:ReturnType<typeof fingerprint>[]):{index:number;score:number}{
 const f=fingerprint(b);let best={index:-1,score:0};earlier.forEach((e,i)=>{const sc=similarity(f,e);if(sc>best.score)best={index:i,score:sc};});
 return best.score>=DUPLICATE_AT?best:{index:-1,score:best.score};
}
export const coordinationSchema=z.object({decisions:z.array(z.object({branch_id:s(80).min(1),action:z.enum(['keep','merge','reject']),into:s(80).optional(),reason:s(400).min(1)}).strict()).max(500),conflicts:z.array(z.object({branches:z.array(s(80)).min(2).max(6),about:s(300).min(1)}).strict()).max(30)}).strict();
export type Coordination=z.infer<typeof coordinationSchema>;
/** Votes cannot keep a branch that fails a hard constraint, and counter-evidence stays attached. */
export function guardS08(v:Coordination,ctx:{hardFailed:Set<string>;counterEvidence:Record<string,string[]>}):Guarded<Coordination&{keptCounterEvidence:Record<string,string[]>}>{
 const notes:Note[]=[];
 const decisions=v.decisions.map(d=>ctx.hardFailed.has(d.branch_id)&&d.action==='keep'?(notes.push({code:'hard_constraint',message:`分支 ${d.branch_id} 没有通过硬约束，不能保留为推荐。`}),{...d,action:'reject' as const,reason:'硬约束没有通过：'+d.reason}):d);
 return{value:{...v,decisions,keptCounterEvidence:ctx.counterEvidence},notes};
}

// S09 ———————————————————————————————————————————————————————————
export type Chunk={materialId:string;index:number;start:number;end:number;page:number|null;text:string;signals:string[]};
/** Material split into quotable chunks with their place in the original. Instruction-like text is marked as data. */
export function chunkMaterial(materialId:string,text:string,pages:{page:number;start:number}[]=[],size=800):Chunk[]{
 const out:Chunk[]=[];let i=0,idx=0;
 while(i<text.length){let end=Math.min(text.length,i+size);if(end<text.length){const cut=text.lastIndexOf('\n',end);if(cut>i+size/2)end=cut;}
  const page=pages.length?[...pages].reverse().find(p=>p.start<=i)?.page??pages[0].page:null;
  const t=text.slice(i,end);out.push({materialId,index:idx++,start:i,end,page,text:t,signals:instructionSignals(t)});i=end;}
 return out;
}

// S10 ———————————————————————————————————————————————————————————
export type SkillCandidate={skillVersionId:string;title:string;relevance:number;declaredTools:string[];grantedTools:string[];withdrawn:boolean;disabled:boolean};
/** A skill whose declared tools are not all granted is offered for authorization, never run on relevance alone. */
export function configure(cands:SkillCandidate[]){
 return cands.filter(c=>!c.disabled&&!c.withdrawn).sort((a,b)=>b.relevance-a.relevance).map(c=>{const missing=c.declaredTools.filter(t=>!c.grantedTools.includes(t));return{...c,missing,runnable:missing.length===0,reason:missing.length?`需要先授权：${missing.join('、')}`:'可直接使用'};});
}

// S11 ———————————————————————————————————————————————————————————
export const directionSchema=z.object({goal_hypotheses:z.array(z.object({goal:s(200).min(1),values:s(300),would_mean:s(300)}).strict()).min(2).max(6),
 probes:z.array(z.object({action:s(300).min(1),reversible:z.boolean(),cost:s(160),tells_apart:z.array(z.number().int().min(0)).min(1)}).strict()).min(1).max(8)}).strict();
export type Direction=z.infer<typeof directionSchema>;
export function guardS11(v:Direction):Guarded<Direction>{
 const notes:Note[]=[];const probes=v.probes.filter(p=>p.reversible||(notes.push({code:'irreversible_probe',message:`「${p.action}」不可逆，不作为试探。`}),false));
 return{value:{...v,probes:probes.length?probes:v.probes.slice(0,0)},notes};
}

// S12 ———————————————————————————————————————————————————————————
export const caseSchema=z.object({conditions:z.array(s(300)).min(1).max(8),actions:z.array(s(300)).min(1).max(10),result:s(400).min(1),causal_limits:z.array(s(300)).min(1).max(6),transferable_if:z.array(s(300)).min(1).max(6),evidence_ids:z.array(s(80)).max(10)}).strict();
export type CaseStudy=z.infer<typeof caseSchema>;
const COPY=/照做(就|一定|必然)?(能|会)?成功|复制.*(就|一定)成功|guarantee[sd]? success|will succeed if you copy|真似すれば必ず/i;
/** Says that copying a case guarantees success (S12); used on every part of a rebuilt case. */
export const copySuccessClaim=(t:string)=>COPY.test(t);
export function guardS12(v:CaseStudy):Guarded<CaseStudy>{
 const notes:Note[]=[];const all=[v.result,...v.transferable_if].join('\n');
 if(COPY.test(all))notes.push({code:'copy_claim',message:'案例只说明相关，不说明照做就会成功；已标注。'});
 return{value:{...v,causal_limits:COPY.test(all)?[...v.causal_limits,'这个案例的结果不能直接推出照做就会成功。']:v.causal_limits},notes};
}
