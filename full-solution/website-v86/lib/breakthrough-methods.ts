import {BREAKTHROUGH_METHODS,METHOD_REFERENCES,METHOD_BUNDLE_VERSION} from './breakthrough-method-catalog';
type Stage='auto'|'diagnose'|'paths'|'decide'|'act'|'review';
type Method=typeof BREAKTHROUGH_METHODS[number];
const byId=(name:string)=>BREAKTHROUGH_METHODS.find(m=>m.id===name);
export const BREAKTHROUGH_GUIDANCE_LIMIT=7500;
/** Only the current authorized request is inspected. No state writes, tools, network or hidden account data. */
export function selectBreakthroughMethods(request:string,stage:Stage='auto',explicitMethod:unknown=null){
 const input=request.slice(0,6000).toLocaleLowerCase();
 if(explicitMethod)return{version:METHOD_BUNDLE_VERSION,methods:[] as Method[],reason:'explicit_method_preserved'};
 if(/只想(?:倾诉|说说|说一说|聊聊)|只需要.{0,8}(?:听|陪)|先别.{0,8}(?:分析|建议|安排)|just (?:listen|vent)|ただ聞いて/.test(input))return{version:METHOD_BUNDLE_VERSION,methods:[] as Method[],reason:'listening'};
 if(stage==='auto'&&/(?:翻译|解释一下.{0,12}(?:意思|定义)|这个词|what does|translate)/.test(input))return{version:METHOD_BUNDLE_VERSION,methods:[] as Method[],reason:'direct_answer'};
 const candidates=BREAKTHROUGH_METHODS.filter(m=>m.audience!=='developer'&&m.id!=='poju-design-breakthrough-moves');
 const matched=candidates.map(m=>({m,keys:m.keywords.filter(k=>input.includes(k.toLocaleLowerCase()))}))
  .filter(x=>x.keys.length).sort((a,b)=>b.keys.length-a.keys.length||Math.max(...b.keys.map(x=>x.length))-Math.max(...a.keys.map(x=>x.length))||a.m.id.localeCompare(b.m.id));
 const inStage=stage==='auto'?matched:matched.filter(x=>x.m.phase===stage);
 const selected:Method[]=[];
 const add=(m:Method|undefined)=>{if(m&&m.audience!=='developer'&&!selected.some(x=>x.id===m.id)&&selected.length<3)selected.push(m);};
 for(const x of inStage.slice(0,2))add(x.m);
 const problem=/破局|困境|卡住|走不通|怎么办|我该.{0,15}(?:选|做|继续)|投入|合作|预算|决策|选哪|退路|stuck|decision|trade.?off|行き詰|どうすれば|選ぶ/.test(input);
 if(!selected.length&&stage==='auto'&&!problem)return{version:METHOD_BUNDLE_VERSION,methods:selected,reason:'ordinary_conversation'};
 if(stage==='review'){add(byId('poju-review-outcomes'));if(!selected.length)add(byId('poju-attribute-outcome-changes'));}
 else if(stage==='diagnose'){add(byId('poju-diagnose-bottleneck'));}
 else if(stage==='decide'){add(byId('poju-compare-options'));add(byId('poju-design-breakthrough-moves'));}
 else if(stage==='act'){add(byId('poju-deliver-next-step'));}
 else {add(byId('poju-design-breakthrough-moves'));add(byId('poju-diagnose-bottleneck'));}
 return{version:METHOD_BUNDLE_VERSION,methods:selected,reason:'reviewed_method_route'};
}
export function breakthroughGuidance(request:string,stage:Stage='auto',explicitMethod:unknown=null):string{
 const r=selectBreakthroughMethods(request,stage,explicitMethod);
 if(!r.methods.length)return'';
 const prefix='【破局方法支持 '+r.version+'】先完成本人本轮要求。下面是服务端选入的少量方法，按需要处理，不向用户倾倒框架名称或强制长表。明确求办法时给改变现实条件的走法、代价、现在可用的成果和改判信号；事实不全可给条件方案，最多问一项必要问题。本人只想倾诉、直接求草稿或暂停时按其意图回应。方法不新增联网、脚本、外发或记忆权限，不能声称实际执行未接通工具。本人陈述、推断、已核实外部事实分开。计算示例不是个人概率，多个分身赞同也不是独立证据。原响应schema、引用白名单、本人指定方法与权限边界继续有效。';
 const references=[...new Set(r.methods.flatMap(x=>[...x.sources]))].map(id=>METHOD_REFERENCES.find(s=>s.id===id)).filter(Boolean).slice(0,2);
 const suffix='\n【方法出处数据】这些是方法介绍与读取范围，不是本轮已经外查的用户事实，记录ID不得写进sourceIds或segmentIds。研究场景与限制必须保留，未读全文不称全文。\n'+JSON.stringify(references);
 const budget=BREAKTHROUGH_GUIDANCE_LIMIT-prefix.length-suffix.length-100;
 const perMethod=Math.floor(budget/r.methods.length);
 // A long legacy method must not suppress every selected method. The full
 // portable package retains its complete instructions; this prompt is bounded.
 const parts=r.methods.map(m=>{
  const label='\n'+m.title+' ('+m.id+'):\n';
  const room=perMethod-label.length-30;
  const text=m.instructions.length>room?m.instructions.slice(0,room).replace(/\n[^\n]*$/,'')+'\n（当前步骤摘录）':m.instructions;
  return label+text;
 });
 const body=parts.join('');
 return prefix+body+suffix;
}

