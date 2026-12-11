// 破局AI的分身（2026-11-12 续十）: what the model must return when the person talks to one possible self of an
// exploration, and when the delivered selves question each other at a round table; the guards that decide what of it
// may stand; and the fixed sample output of the sample space. Pure: no I/O.
//  - A 分身 here is one route of the run seen as "the you who took this route". The 100–500 selves of a run are drafted
//    in batches (≤25 per call, S07); only the delivered ones can be talked to, and every reply is one real model call.
//  - Talking follows the "Future You" study (MIT Media Lab, 2024: a conversation with an AI-generated future self): the
//    self speaks in the first person, from the route's own content, the person's situation and the checked sources,
//    never predicts success, and names what the route costs and when to leave it.
//  - The round table follows multi-agent debate (Du et al., 2023): each self opens independently (one call each), then the
//    challenged selves reply (one call). It finds blind spots; it is not evidence and changes no ranking.
import {z} from 'zod';

const t=(n:number)=>z.string().transform(s=>s.trim().slice(0,n));
const tn=(n:number)=>z.string().nullable().transform(s=>s===null?null:(s.trim().slice(0,n)||null));
const list=<T extends z.ZodTypeAny>(x:T,n:number)=>z.array(x).transform(a=>a.slice(0,n));
type J=Record<string,unknown>;
const S:J={type:'string'},SN:J={type:['string','null']},B:J={type:'boolean'};
const A=(items:J,max:number):J=>({type:'array',items,maxItems:max});
const O=(props:Record<string,J>):J=>({type:'object',properties:props,required:Object.keys(props),additionalProperties:false});

/** Route fields a reply may point to as its basis. */
export const ROUTE_FIELDS=['summary','why_fits','premises','needs','entry_conditions','dependencies','risks','counterexamples','unknowns','failure_conditions','first_validation','fallback','hard_constraints','review'] as const;
export const MAX_TABLE=6;
export const MAX_QUESTION=1000;
export const HISTORY=6;

// ——— talking to one self ——————————————————————————————————————————————————
export const TALK_SYSTEM='任务：分身对话。你是这个人“选了这条路线之后的自己”——一个可能的分身，不是真人，也不是预言。用第一人称“我”和本人说话，回答本人这次的问题（question）。'+
 '只依据给出的路线内容（route）、本人的处境（person）和已经在原文里逐字核对过的来源（evidence）；没有依据的事写“我不知道”，或放进 unknowns。不编造经历、机构、数字、结果或来源。'+
 '不要说这条路一定会成功，也不要说“我已经做到了”；要说清楚这条路要付出什么、最可能卡在哪里、什么情况下应该退出（failure_conditions、fallback）。route.review 不为空时，说明这条路线在复核时被淘汰的原因，不要回避。'+
 '本人问到别的路线时可以比较，但只依据 other_routes 里给出的名称和你自己路线的内容。conversation 是前面的对话，保持一致。'+
 'basis 列出这次实际用到的依据：kind=route 时 ref 写路线字段名（例如 risks、first_validation），kind=person 时 ref 写处境条目 id，kind=evidence 时 ref 写来源 id；text 写这条依据的要点。'+
 'check_next 写一件本人最该先核对或先做的小事，没有就写 null。语气平实、诚实，像在跟过去的自己说话。reply 不超过 300 字。';
export const talkOut=z.object({
 reply:t(1500).pipe(z.string().min(1)),
 basis:list(z.object({kind:z.enum(['route','person','evidence']),ref:tn(100),text:t(200)}),6),
 unknowns:list(t(200),4),
 check_next:tn(300),
});
export type TalkOut=z.output<typeof talkOut>;
export const talkJson=O({reply:S,basis:A(O({kind:{type:'string',enum:['route','person','evidence']},ref:SN,text:S}),6),unknowns:A(S,4),check_next:SN});

export type Basis={kind:'route'|'person'|'evidence';ref:string|null;text:string};
export type TalkData={runId:string;candidateId:string;n:number;question:string;state:'queued'|'done'|'failed';jobId:string;
 reply:string|null;basis:Basis[];unknowns:string[];checkNext:string|null;notes:string[];error:string|null;sample:boolean;answeredAt:string|null;
 /** Keys already used after rate limits (each retry goes under the next key), and same-key retries after other errors. */tries?:number;soft?:number};

const CLAIMS_VERIFIED=/已核实|已经核实|已证实|已经证实|被证实|得到证实|verified|proven|確認済み|実証済み/i;
/** What of a reply stands: the basis must point to this route's fields, the person's situation items or the sources
 *  checked against their original; anything else is dropped and said. A reply that calls something verified while the
 *  route has no checked direct source gets a note. */
export function guardTalk(o:TalkOut,allowed:{situation:Set<string>;evidence:Set<string>;directSupport:boolean}){
 const notes:string[]=[];let dropped=0;
 const basis=o.basis.filter(b=>{
  const ok=b.kind==='route'?!!b.ref&&(ROUTE_FIELDS as readonly string[]).includes(b.ref):b.kind==='person'?!!b.ref&&allowed.situation.has(b.ref):!!b.ref&&allowed.evidence.has(b.ref);
  if(!ok)dropped++;return ok;
 });
 if(dropped)notes.push('分身给出的依据里有找不到出处的，已去掉。');
 if(!allowed.directSupport&&CLAIMS_VERIFIED.test(o.reply))notes.push('这条路线没有在原文里核对过的直接来源；分身说“已核实”的地方不能当真。');
 return{reply:o.reply,basis,unknowns:o.unknowns,checkNext:o.check_next,notes};
}

// ——— the round table ————————————————————————————————————————————————————
export const OPEN_SYSTEM='任务：分身圆桌第一轮。你是“选了 you 这条路线的那个人”——一个可能的分身。读完其他分身的路线（others）后，站在自己的路线上发言：'+
 'stand 写你这条路最站得住的理由（依据路线内容、硬约束核对或本人处境，不编造）；weak_spot 坦白你这条路最薄弱的一点；'+
 'challenge 向一位其他分身提出最具体、最尖锐的质疑：target_id 写对方 id，text 指出对方路线里与本人处境、硬约束或证据不符的地方，或者被低估的代价；没有值得质疑的，target_id 写 null。'+
 'concede 写哪位分身的路线在哪一点上比你强（target_id 写对方 id），没有就都写 null。不要靠票数或口气定输赢；不编造数字、机构或来源。用第一人称。';
export const openOut=z.object({
 stand:t(400),weak_spot:t(300),
 challenge:z.object({target_id:tn(100),text:t(400)}),
 concede:z.object({target_id:tn(100),text:tn(300)}),
});
export type OpenOut=z.output<typeof openOut>;
export const openJson=O({stand:S,weak_spot:S,challenge:O({target_id:SN,text:S}),concede:O({target_id:SN,text:SN})});

export const REPLY_SYSTEM='任务：分身圆桌第二轮。challenges 列出每位分身收到的质疑。让每位被质疑的分身用第一人称回应：replies 每条写 route_id（被质疑的分身 id）、to（提出质疑的分身 id）、'+
 'text（回应：承认哪里说得对，说明哪里被误解，还有什么需要本人去核对）、concedes（是否承认这个质疑成立）。'+
 '最后 open_questions 列出 1–5 个讨论后仍然没有答案、需要本人去核对或决定的问题，about_ids 写相关路线 id。不要宣布哪条路线获胜，不编造数字、机构或来源。';
export const replyOut=z.object({
 replies:list(z.object({route_id:t(100),to:t(100),text:t(500),concedes:z.boolean()}),12),
 open_questions:list(z.object({text:t(300),about_ids:list(t(100),6)}),5),
});
export type ReplyOut=z.output<typeof replyOut>;
export const replyJson=O({replies:A(O({route_id:S,to:S,text:S,concedes:B}),12),open_questions:A(O({text:S,about_ids:A(S,6)}),5)});

export type Opening={stand:string;weakSpot:string;challenge:{targetId:string|null;text:string};concede:{targetId:string|null;text:string|null}};
export type TableState='queued'|'running'|'done'|'partial'|'failed';
export type RoundtableData={runId:string;n:number;state:TableState;jobId:string;participants:{id:string;title:string}[];
 openings:Record<string,Opening>;failedOpenings:Record<string,string>;
 replies:{routeId:string;to:string;text:string;concedes:boolean}[];openQuestions:{text:string;about:string[]}[];
 notes:string[];error:string|null;sample:boolean;calls:number;endedAt:string|null;
 tries?:Record<string,number>;soft?:Record<string,number>;replyTries?:number;replySoft?:number};

/** An opening stands as given, except a challenge or concession aimed at no other participant loses its target. */
export function guardOpen(o:OpenOut,self:string,others:Set<string>):{opening:Opening;dropped:boolean}{
 const valid=(id:string|null)=>!!id&&id!==self&&others.has(id);
 const ch=valid(o.challenge.target_id)?o.challenge.target_id:null;const co=valid(o.concede.target_id)?o.concede.target_id:null;
 return{opening:{stand:o.stand,weakSpot:o.weak_spot,challenge:{targetId:ch,text:ch?o.challenge.text:''},concede:{targetId:co,text:co?o.concede.text:null}},
  dropped:(!!o.challenge.target_id&&!ch)||(!!o.concede.target_id&&!co)};
}
/** Replies stand only where the challenge was actually made (route_id was challenged by `to`); one reply per challenge. */
export function guardReplies(o:ReplyOut,challenges:{target:string;from:string}[],ids:Set<string>){
 const want=new Set(challenges.map(c=>c.target+'<'+c.from));const seen=new Set<string>();let dropped=0;
 const replies=o.replies.filter(r=>{const k=r.route_id+'<'+r.to;if(!want.has(k)||seen.has(k)){dropped++;return false;}seen.add(k);return true;})
  .map(r=>({routeId:r.route_id,to:r.to,text:r.text,concedes:r.concedes}));
 const openQuestions=o.open_questions.map(q=>({text:q.text,about:q.about_ids.filter(id=>ids.has(id))})).filter(q=>q.text);
 return{replies,openQuestions,dropped};
}
/** Who sits at the table: the delivered selves that passed the hard constraints, in rank order, at most six. */
export function tableOf<T extends {id:string;tier:string;mergedInto?:string|null;dropped?:unknown}>(ranked:T[]):T[]{
 return ranked.filter(x=>!x.mergedInto&&!x.dropped&&x.tier!=='fail').slice(0,MAX_TABLE);
}

// ——— sample space (not AI) ————————————————————————————————————————————————
export const DEMO_TALK={
 reply:'我是选了这条路的你。先说代价：每周要固定挤出几个小时，前三个月看不到明显的回报。我最担心的是“最小验证动作”做完以后没有人给反馈——如果两周都约不到人，就该按退出条件停下来，换备选方案。这是示例空间的固定回答，不是 AI 生成的。',
 unknowns:['我不知道你的公司会不会支持这件事。'],
 check_next:'先把“最小验证动作”约在本周的一个具体时间。',
};
export function demoTalk(r:{input:any}){
 return{reply:DEMO_TALK.reply,basis:[{kind:'route',ref:'risks',text:'这条路线自己写的风险'},{kind:'route',ref:'first_validation',text:'两周约不到人就停下'}],unknowns:DEMO_TALK.unknowns,check_next:DEMO_TALK.check_next};
}
export const DEMO_OPEN={
 stand:'我这条路保留了现在的收入，可以边做边看，随时回头。',
 weak_spot:'我最薄弱的地方是进展慢，可能一年后还在原地。',
 challenge:'你的路线要求的投入，和本人说的每周可用时间对不上，代价被低估了。',
 concede:'在积累真实作品这一点上，你的路线比我快。',
};
export function demoOpen(r:{input:any}){
 const other=(r.input?.others??[])[0]?.id??null;
 return{stand:DEMO_OPEN.stand,weak_spot:DEMO_OPEN.weak_spot,challenge:{target_id:other,text:DEMO_OPEN.challenge},concede:{target_id:other,text:DEMO_OPEN.concede}};
}
export const DEMO_REPLY={text:'这个质疑有一部分成立：时间确实紧。我会先用两周试一个最小版本，再决定要不要加码。',question:'每周到底能固定拿出几个小时？这决定了哪条路线现实。'};
export function demoReply(r:{input:any}){
 const cs:{route_id:string;from:string}[]=(r.input?.challenges??[]).map((c:any)=>({route_id:c.route_id,from:c.from}));
 return{replies:cs.map(c=>({route_id:c.route_id,to:c.from,text:DEMO_REPLY.text,concedes:true})),open_questions:[{text:DEMO_REPLY.question,about_ids:cs.slice(0,2).map(c=>c.route_id)}]};
}
