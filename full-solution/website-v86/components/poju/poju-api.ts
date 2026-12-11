// Shared client helpers for the 破局AI shell. Same request headers and owner checks as the classic studio.
import type {StudioWorld} from '../../lib/studio-types';
import type {Lang,Vars} from '../../lib/i18n/core';

/** The page's interface language (components/poju/poju-i18n), registered by the 破局AI shell (poju-app) with
 *  registerPageI18n(). This file has no runtime imports so node tests can load it directly; poju-self-picker and the
 *  shared components outside this folder (file-export, response-text, studio-app's DocumentInput) read the same
 *  registration for the same reason. Without it (tests, the classic page) the Chinese source text is shown. */
export type PageI18n={t:(src:string,vars?:Vars)=>string;tx:(text:string)=>string;currentLang:()=>Lang;locale:()=>string};
export function registerPageI18n(i18n:PageI18n){(globalThis as {__pojuI18n?:PageI18n}).__pojuI18n=i18n;}
const page=()=>(globalThis as {__pojuI18n?:PageI18n}).__pojuI18n;
const t=(src:string,vars?:Vars)=>page()?.t(src,vars)??(vars?src.replace(/\{(\w+)\}/g,(w,n:string)=>vars[n]==null?w:String(vars[n])):src);
/** Marks Chinese text that is not interface text (same as keep() in poju-i18n). */
const keep=(s:string)=>s;
/** Same value as LANG_HEADER in lib/i18n/core (the type keeps the two equal), written here so this file needs no import. */
const LANG_HEADER:typeof import('../../lib/i18n/core').LANG_HEADER='x-poju-lang';

export type Request=(path:string,body?:unknown,method?:string)=>Promise<any>;
export type ApiError=Error&{code?:string;status?:number};

export const opId=()=>crypto.randomUUID();
export async function sha256(text:string){const v=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');}

export function makeRequest(world:StudioWorld|null,onUnauthorized:()=>void,signal?:AbortSignal):Request{
 const life=JSON.stringify(Object.fromEntries([...(world?.selves??[]),...(world?.trashedSelves??[])].map(s=>[s.id,s.lifecycleVersion??0])));
 return async(path,body,method='POST')=>{
  const r=await fetch(path,{method:body===undefined?'GET':method,credentials:'same-origin',headers:{[LANG_HEADER]:page()?.currentLang()??'zh',...(body===undefined?{}:{'content-type':'application/json','X-Island-Self-Lifecycle':life}),...((body!==undefined||!/^\/api\/world(?:[?]|$)/.test(path))&&world?.ownerKey?{'X-Island-Expected-Owner':world.ownerKey}:{})},body:body===undefined?undefined:JSON.stringify(body),signal});
  if(r.status===401&&!signal?.aborted)onUnauthorized();
  let data:any;try{data=await r.json();}catch(error){
   if(signal?.aborted)throw error;
   throw Object.assign(new Error(t('没有收到可核对的结果，你的输入还在。请检查网络后重试。')),{status:r.status});
  }
  if(!r.ok)throw Object.assign(new Error(data?.error?.message??t('这次没有确认保存，输入还在。')),{code:data?.error?.code,status:r.status});
  return data;
 };
}

/** Device copy of unsent input or unsaved edits: kept 24h, scoped to owner and generation. */
export const local={
 get<T=any>(key:string):T|null{try{const v=JSON.parse(localStorage.getItem(key)||'null');if(!v||!Number.isFinite(v.expiresAt)||v.expiresAt<=Date.now()){localStorage.removeItem(key);return null;}return v.value as T;}catch{return null;}},
 set(key:string,value:unknown){try{if(value===null||value===undefined||value==='')localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify({value,expiresAt:Date.now()+86400000}));return true;}catch{return false;}},
};

/** How long ago, in the interface language ("刚刚", "5分钟前", "11月5日"; older dates as the language writes a day). */
export function when(at?:string){if(!at)return '';const d=new Date(at),diff=Date.now()-d.getTime();if(diff<60000)return t('刚刚');if(diff<3600000)return t('{n}分钟前',{n:Math.floor(diff/60000)});if(diff<86400000)return t('{n}小时前',{n:Math.floor(diff/3600000)});
 const p=page();return p&&p.currentLang()!=='zh'?new Intl.DateTimeFormat(p.locale(),{month:'short',day:'numeric'}).format(d):t('{m}月{d}日',{m:d.getMonth()+1,d:d.getDate()});}

// What the owner types is read in Chinese, English or Japanese (2026-11-11). Each rule keeps its Chinese pattern exactly;
// the English patterns apply only to text that is mostly Latin letters and the Japanese ones only to text with kana, so
// Chinese input (more Chinese characters than Latin letters, no kana) is read exactly as before.
const isEn=(s:string)=>(s.match(/[A-Za-z]/g)?.length??0)>(s.match(/[぀-ヿ㐀-鿿]/g)?.length??0);
const isJa=(s:string)=>/[぀-ヿ]/.test(s);
const also=(s:string,en:RegExp,ja:RegExp)=>(isEn(s)&&en.test(s))||(isJa(s)&&ja.test(s));
const EN_WRITE_VERB='write|draft|compose|prepare|put together|make|create|outline|list|rewrite|redraft|polish|turn';
const EN={
 chatFirst:/\b(?:don'?t|do not|no need to|not yet|without)\s+(?:writ\w*|draft\w*)|\b(?:talk|discuss|think)\b[^.?!]{0,20}\bfirst\b|\bfirst,?\s+(?:let'?s\s+)?(?:talk|discuss|think)\b|\blet'?s (?:talk|discuss|think)\b|\bhelp me think\b|\bcompare\b/i,
 write:new RegExp(`\\b(?:${EN_WRITE_VERB})\\b[^.?!]{0,40}?\\b(?:drafts?|plans?|proposals?|outlines?|checklists?|lists?|e-?mails?|letters?|statements?|résumés?|resumes?|cvs?|reports?|schedules?|timetables?|summary|summaries|introductions?|intro|essays?|memos?|agendas?|timelines?|tables?|scripts?|bios?)\\b|\\b(?:rewrite|redraft|polish|proofread)\\b|\\bwrite\\b[^.?!]{0,20}\\b(?:clearly|clear|up|out)\\b`,'i'),
 asked:new RegExp(`\\b(?:help me|please|can you|could you|would you|will you|i need you to|i'?d like you to|i want you to)\\b[^.?!]{0,40}?\\b(?:${EN_WRITE_VERB})\\b|^\\s*(?:please\\s+)?(?:${EN_WRITE_VERB})\\b`,'i'),
 question:/[?？]\s*$|\bwhat (?:should|do|can|must) i do\b|\bwhere (?:do|should|can) i (?:start|begin)\b|\bwhat (?:comes )?first\b|\bshould i\b|\bdo i need to\b|\bwhether\b|\bwhy\b|\bhow (?:should|do|can) i (?:plan|schedule|choose|pick|arrange|split|prioriti[sz]e)\b/i,
 draft:/\b(?:write|writing|draft|drafting|rewrite|redraft|polish|proofread|plan|proposal|outline|checklist|e-?mail|letter|statement|résumé|resume|cv|report|schedule|timetable|script|essay|memo|cover letter)\b|\bprepare an?\b|\bput together\b/i,
 noDraft:/\b(?:don'?t|do not|no need to|not yet)\s+(?:writ\w*|draft\w*)|\b(?:talk|discuss|think)\b[^.?!]{0,20}\bfirst\b|\blet'?s (?:talk|discuss)\b|\bhelp me think\b|\bcompare\b/i,
 update:/\b(?:only (?:have|got|has|\d)|only (?:\w+ )?left|now (?:i|we|it|only|there)|changed? (?:it )?to|switch(?:ed)? to|no longer|not any ?more|can'?t make it|won'?t make it|postponed?|delayed|pushed back|moved (?:up|forward|earlier)|brought forward|(?:reduced?|cut|increased?) (?:to|by)|actually|update|new (?:info|information|situation|condition)|it turns out|instead)\b/i,
 derive:/\b(?:spoken|speech|script|talk(?:ing)? points|presentation|pitch|interview|follow-up questions?|summary|abstract|e-?mail|outline|slides?|ppt|deck|short(?:er)? version|one[- ]pager|one page|defen[cs]e)\b/i,
 remark:/\b(?:feedback|pointed out|points out|asked me|asks me|follow(?:s|ed)? up|what(?:'s| is) the basis|basis for|evidence for|is wrong|isn'?t right|not right|has (?:a )?problems?|there(?:'s| is) a problem|(?:teacher|professor|advisor|adviser|supervisor|mentor|reviewer|boss|manager) (?:said|says|thinks|asked|commented)|interviewer)\b/i,
 review:/\b(?:check|review|look (?:at|over)|examine|find|point out|critique|assess|go through)\b[^.?!]{0,30}?\b(?:arguments?|reasoning|logic|evidence|gaps?|holes?|weak(?:ness|nesses| points?| spots?)|flaws?|problems?|issues?|claims?)\b|\bargument check\b/i,
 script:/\b(?:spoken|speech|speaking (?:notes|script)|talking points|script|say (?:it |this )?(?:aloud|out loud)|read (?:it |this )?aloud)\b|\b(?:[1-5]|one|two|three|four|five)[- ]?min(?:ute)?s?\b[^.?!]{0,20}\b(?:talk|speech|pitch|intro(?:duction)?|presentation|spoken|say|present|explain)/i,
 diagnose:/\bmost needs? (?:to be )?(?:chang|fix|revis|improv|work)\w*|\bone (?:place|thing|spot|part|change)\b[^.?!]{0,30}\b(?:change|fix|revise|improve)|\bbiggest (?:problem|issue|weakness)\b|\bwhat (?:should i|to) (?:change|fix) first\b|\bwhich (?:part|place|section|one) (?:should i|to) (?:change|fix) first\b|\bworth (?:changing|fixing) first\b/i,
 revise:/\b(?:revise|revision|edit|amend|modify|change it|apply (?:the |these |those )?(?:suggestions|comments|changes|feedback|edits)|accept (?:the )?(?:suggestions|changes|edits)|incorporate)\b|\b(?:based on|according to|following|per) (?:the |your )?(?:review|check|comments|feedback|suggestions|advice)\b[^.?!]{0,20}\b(?:change|fix|update)\b/i,
};
const JA={
 chatFirst:/書かないで|書かなくて(?:いい|よい|大丈夫)|文書にしなくて(?:いい|よい|大丈夫)|まだ書かな|まず(?:話|相談|考え)|先に(?:話|相談|考え)|一緒に考え|比較して|比べて/,
 write:/(?:下書き|草稿|原稿|計画|プラン|企画書|提案書|アウトライン|構成案|チェックリスト|リスト|メール|手紙|レター|志望動機|自己PR|自己紹介|履歴書|職務経歴書|レポート|報告書|スケジュール|予定表|予定|まとめ|要約|紹介文|文章|表)[^。？?！!]{0,14}?(?:書い|書き|書く|作成|作っ|作る|作り|起草|まとめ|リストに|リストアップ|整理し)|(?:下書き|草稿|初稿)を(?:お願い|ください)|書き直|推敲|添削|リライト|わかりやすく書|はっきり書/,
 asked:/(?:書い|作成し|作っ|起草し|まとめ|書き直し|推敲し|添削し|リストアップし|リストにし|整理し|挙げ)て?(?:ください|下さい|くれ|もらえ|もらいたい|ほしい|欲しい|いただけ)|(?:書い|作っ|起草し|まとめ|書き直し)て(?:。|$)|をお願い/,
 question:/[？?]\s*$|まず何を|何から(?:始め|手を付け|やれ|すれ|やる)|どこから(?:始め|手を付け)|どうすれば|どうしたら|すべき(?:です)?か|した(?:方|ほう)が(?:いい|良い)(?:です|でしょう)?か|べきでしょうか|なぜ|どうして|どう(?:選|決め|組|配分|分け)/,
 draft:/書いて|書く|書き|起草|下書き|草稿|原稿|作成|まとめて|推敲|添削|リライト|計画|プラン|企画書|提案書|アウトライン|チェックリスト|メール|手紙|志望動機|履歴書|職務経歴書|レポート|報告書|スケジュール|予定表|準備して/,
 noDraft:/書かないで|書かなくて(?:いい|よい|大丈夫)|まだ書かな|まず(?:話|相談|考え)|先に(?:話|相談|考え)|一緒に考え|比較して|比べて/,
 update:/しかない|しかありません|だけ(?:に)?なった|残り|になりました|になった|に変わ|に変更|変えて|変更|今は|現在|新しい(?:状況|情報|条件)|もう(?:ない|しない|できない|やらない)|間に合わ|延期|前倒し|早まっ|減っ|減ら|増え|増や|実は|更新/,
 derive:/口頭|口述|話す(?:用|ため)?の?原稿|スピーチ|講演|発表|面接|追加の?質問|深掘り|要約|サマリー|メール|アウトライン|スライド|PPT|パワポ|プレゼン|短縮版|簡易版|1ページ|１ページ|一枚|審査/,
 remark:/フィードバック|指摘(?:され|が|を受け)|聞かれ|質問され|突っ込まれ|根拠は(?:何|なん)|根拠を(?:聞|問)|間違って|正しくない|おかしい|問題がある|(?:先生|教授|指導教員|上司|面接官)(?:が|から|に)[^。]{0,30}?(?:言われ|言っ|言いま|指摘|聞かれ|質問|コメント)/,
 review:/(?:論証|論点|論理|根拠|証拠|穴|弱点|問題点|矛盾)[^。]{0,12}(?:チェック|確認|検討|点検|見て|指摘|探して|洗い出|検証)|(?:チェック|確認|点検|検証)[^。]{0,6}(?:論証|論理|根拠)|論証チェック/,
 script:/口頭|口述|話す(?:用|ため)?の?原稿|スピーチ原稿|発表原稿|読み上げ|声に出して|[一二三四五1-5１-５]\s*分(?:間)?[^。]{0,8}(?:話|説明|紹介|発表|スピーチ|プレゼン)/,
 diagnose:/(?:最も|一番|いちばん|真っ先に)(?:直す|直した|修正す|改善す|手を入れる)べき|まず(?:どこ|どれ|何)を直|最優先で直|最大の問題|一番の問題|いちばんの問題/,
 revise:/修訂|修正し|改訂|直して|手直し|反映して|取り入れて|(?:チェック|指摘|意見|提案|アドバイス|コメント)[^。]{0,8}(?:に沿って|どおり|通り|を踏まえて|に従って)[^。]{0,6}(?:直|修正)/,
};

/** Home (2026-11-09): judge the whole sentence. Only an explicit request to write something becomes a draft; a question
 *  about what to do ("我先做什么？") is answered first, even when it mentions 简历, 计划 or 邮件. */
export function homeIntent(text:string):'draft'|'chat'{const t=String(text??'');
 if(/(先|暂时)?(别|不要|不用|无需)(写|起草)|先(聊|讨论|想清楚)|帮我想想|比较一下/.test(t)||also(t,EN.chatFirst,JA.chatFirst))return 'chat';
 const write=/(写|起草|拟|撰写|整理|改写|润色|列|出|做)(一|几|个|两)?[份篇封段版张个条]?[^，。？?！!]{0,14}(初稿|草稿|稿|计划|方案|提纲|大纲|清单|邮件|信|陈述|简历|报告|对照表|表|安排|介绍|总结)|写(清楚|好|成|出来)|起草|润色|改写/.test(t)||also(t,EN.write,JA.write);
 const asked=/(帮我|请|麻烦|给我|替我|帮忙)[^，。？?！!]{0,14}(写|起草|拟|撰写|整理|改写|润色|列|做)/.test(t)||/^\s*(写|起草|拟|整理|改写|润色|列)/.test(t)||also(t,EN.asked,JA.asked);
 const question=/[？?]\s*$|先做什么|先做哪|先干(啥|什么)|从哪(里|儿)?(开始|下手|入手)|怎么办|要不要|该不该|是否|为什么|怎么(排|安排|选)/.test(t)||also(t,EN.question,JA.question);
 return write&&(asked||!question)?'draft':'chat';}
/** Words that say nothing about which self is meant: English (4+ letters) and, in Japanese text, everyday kanji. */
const EN_SKIP=new Set('about after again also been before being both could does doing done each even every first from have having help here hour hours into just know like last less make many more most much need next only other over please really right same should some still such sure take than that their them then there these they thing things think this those time today tomorrow very want week weeks what when where which while will with would your minute minutes going start something write writing draft'.split(' '));
const JA_SKIP=/[私僕何事方時間日週今毎分自思考欲願下手伝後前次回最初]/;
/** Which existing self clearly matches this input (local text only: name, setting, its goals and materials). Null unless one clearly leads.
 *  Chinese and the kanji of Japanese text are read as two-character pieces; Japanese katakana words and English words
 *  count whole (an English word also matches its plural). */
export function matchSelf(text:string,selves:{id:string;name:string;idea?:string}[],materials:{selfId:string;title:string;text?:string}[],memories:{selfId:string;text:string;guidance?:{state?:string}}[]){
 const skip=/[的了都在是我你他她它们这那和与及或也就还又很吗呢吧啊么个几些有没不一今天分钟小时半先做什怎该要可以请帮]/;
 const src=String(text??''),ja=isJa(src);
 const grams=new Set<string>();const cjk=src.replace(/[^一-鿿]/g,' ');for(const w of cjk.split(/\s+/))for(let i=0;i<w.length-1;i++){const g=w.slice(i,i+2);if(!skip.test(g)&&!(ja&&JA_SKIP.test(g)))grams.add(g);}
 const words=new Set<string>();
 if(ja)for(const w of src.match(/[ァ-ヺー]{3,}/g)??[])words.add(w);
 if(isEn(src))for(const w of src.toLowerCase().match(/[a-z][a-z'-]{3,}/g)??[])if(!EN_SKIP.has(w))words.add(w);
 const hasWord=(low:string,w:string)=>new RegExp(`(?<![a-z])${(w.length>4?w.replace(/s$/,''):w).replace(/[-']/g,'\\$&')}s?(?![a-z])`).test(low);
 const scored=selves.map(s=>{const hay=[s.name,s.idea??'',...materials.filter(m=>m.selfId===s.id).map(m=>m.title+' '+(m.text??'')),...memories.filter(m=>m.selfId===s.id&&m.guidance?.state==='confirmed').map(m=>m.text)].join(' ');const hit=[...grams].filter(g=>hay.includes(g));if(words.size){const low=hay.toLowerCase();for(const w of words)if(/[a-z]/.test(w)?hasWord(low,w):hay.includes(w))hit.push(w);}return{self:s,hit};}).sort((a,b)=>b.hit.length-a.hit.length);
 const top=scored[0],second=scored[1]?.hit.length??0;return top&&top.hit.length>=2&&top.hit.length>=2*second?{self:top.self,words:top.hit.slice(0,4)}:null;}
/** A writing request goes straight to a draft; otherwise we just talk. The owner can switch before sending. */
export function looksLikeDraft(text:string){return (/写|起草|拟定|拟一|整理成|改写|润色|计划|方案|提纲|大纲|清单|邮件|一封信|陈述|简历|报告|稿|安排|准备一[段份篇]/.test(text)||also(text,EN.draft,JA.draft))&&!/先(别|不要)写|不要写|先(聊|讨论|想清楚)|帮我想想|比较一下/.test(text)&&!also(text,EN.noDraft,JA.noDraft);}
/** New information about the current work (time, condition, change of mind). */
export function looksLikeUpdate(text:string){return /只有|只剩|变成|改成|改为|现在|新情况|不再|来不及|推迟|提前|减少|增加|换成|其实|更新/.test(text)||also(text,EN.update,JA.update);}

/** Another piece made from the current draft: a spoken version, interview prep, summary, email… */
export function looksLikeDerive(text:string){return /口述|讲稿|演讲|面试|追问|发言|摘要|邮件|提纲|PPT|幻灯|简版|一页|讲给|说给|答辩/.test(text)||also(text,EN.derive,JA.derive);}
/** A remark from someone (teacher, interviewer) about the work. */
export function looksLikeRemark(text:string){return /追问|反馈|指出|问我|依据是什么|不对|有问题|老师说|面试官/.test(text)||also(text,EN.remark,JA.remark);}
/** Asking for a check of the argument (not a rewrite). */
export function looksLikeReview(text:string){return /(检查|审|看看|指出|找找).{0,12}(论证|论点|逻辑|证据|漏洞|问题)|论证(检查|有没有问题)/.test(text)||also(text,EN.review,JA.review);}
/** Asking for something to be said aloud. */
export function looksLikeScript(text:string){return /口述|讲稿|发言稿|演讲稿|说给|讲给|[一二三四五1-5]\s*分钟.{0,6}(讲|说|介绍|陈述|口述)/.test(text)||also(text,EN.script,JA.script);}
/** One request for both a check of the draft and a spoken version: two separate deliverables. */
export function looksLikeReviewAndScript(text:string){return looksLikeReview(text)&&looksLikeScript(text);}
/** "最该改的一处": one located problem, not a whole review. */
export function looksLikeDiagnose(text:string){return /最该改|最值得(先)?改|先改哪|哪一处最|最需要改的一处|最大的(一个)?问题/.test(text)||also(text,EN.diagnose,JA.diagnose);}
/** An explicit request to revise the draft itself. */
export function looksLikeRevise(text:string){return /修订|修改|改一下|采纳|按.{0,8}(检查|意见|建议).{0,4}(改|修)/.test(text)||also(text,EN.revise,JA.revise);}
/** Kind of a new deliverable asked for in words. */
export function deliverKindOf(text:string){return looksLikeReview(text)?'review':looksLikeScript(text)?'script':'document';}
/** A method suited to speaking (e.g. 面向读者的改写) among this task's options, other than the one in use. */
export async function scriptSelection(world:{generation:number},request:Request,task:any){try{const v=await request(`/api/temporary-tasks/${task.id}/methods?generation=${world.generation}`);const o=(v.options??[]).find((x:any)=>x.selection?.kind!=='market'&&x.selection?.methodId!==task.method?.methodId&&/读者|口述|讲稿|听众|\b(?:readers?|audiences?|spoken|speech|speaking|listeners?)\b|読者|聴衆|聞き手|口頭|スピーチ/i.test(String(x.label??'')+String(x.name??'')));return o?{selection:o.selection,label:String(o.label??'')}:null;}catch{return null;}}

/** "Deliver one piece" request text: what the owner's message says when it asks for a deliverable. The server writes it in
 *  Chinese (lib/server/task-navigator.ts, navigator/deliver: "请交付一份…"); English and Japanese have the same parts.
 *  deliverPrefix is everything before the owner's own extra request (with its lead-in when there is one);
 *  deliverRequest is the whole text. DELIVER_PREFIX matches the prefix in all three, so a message shows only the
 *  owner's own words. `decision` is the decision word already in that language. */
export type DeliverParts={label:string;path?:string|null;decision?:string|null;request?:string|null};
export function deliverPrefix(lang:Lang,{label,path,decision,request}:DeliverParts){
 if(lang==='en')return `Please deliver: ${label}${path?`, following the path I chose: "${path}"`:decision?`, following my decision: ${decision}`:''}${request?'. Additional requirements: ':''}`;
 if(lang==='ja')return keep(`成果物を1つ作成してください：${label}${path?`（選んだルート「${path}」に沿って）`:decision?`（私の決定「${decision}」に沿って）`:''}${request?'。補足の要望：':''}`);
 return keep(`请交付一份${label}${path?`，按我选择的路径“${path}”`:decision?`，按我的决定：${decision}`:''}${request?'。补充要求：':''}`);
}
export function deliverRequest(lang:Lang,parts:DeliverParts){return deliverPrefix(lang,parts)+(parts.request??'')+(lang==='en'?'.':'。');}
export const DELIVER_PREFIX=/^(?:请交付一份[^。]*?(?:，按[^。]*)?。(?:补充要求：)?|Please deliver: [^\n]*?\.(?: Additional requirements: |$)|成果物を1つ作成してください：[^。]*?。(?:補足の要望：)?)/;


/** Methods the owner already has (enabled bindings on any personal self). */
export async function installedMethods(request:Request){const v=await request('/api/capabilities');const out:{methodId:string;name:string;pack:string}[]=[];for(const b of v.bindings??[]){if(!b.enabled)continue;const p=(v.packages??[]).find((x:any)=>x.id===b.packageId);for(const m of p?.content?.methods??[])if(!out.some(o=>o.methodId===m.id))out.push({methodId:m.id,name:m.name,pack:p.content.name});}return{methods:out,bindings:(v.bindings??[]) as any[]};}
/** Add a free platform pack to a personal self's method library (existing reviewed install, no payment). */
export async function installPlatform(world:{generation:number},request:Request,entry:any,selfId:string){const {bindings}=await installedMethods(request);const b=bindings.find((x:any)=>x.selfId===selfId&&x.packageId==='skillpack-'+entry.contentHash);return request('/api/capabilities/skill-library/install',{generation:world.generation,operationId:opId(),selfId,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:b?.version??0});}
/** Use one installed method for this task only. Returns the updated task, or null when it is not selectable here. */
export async function applyTaskMethod(world:{generation:number},request:Request,task:any,methodId:string){const v=await request(`/api/temporary-tasks/${task.id}/methods?generation=${world.generation}`);const o=(v.options??[]).find((x:any)=>x.selection?.methodId===methodId);if(!o)return null;return (await request(`/api/temporary-tasks/${task.id}/methods`,{generation:world.generation,operationId:opId(),baseVersion:task.version,selection:o.selection})).task;}
/** A task's link to a self, checked against the self as it is now: the server refuses to send or write when the self
 *  changed (or was removed) after it was linked, so the page says so before the owner tries. */
export function assignmentState(task:any,selves:{id:string;version:number;lifecycleVersion?:number}[]){const a=task?.assignment;if(!a)return{linked:false as const,self:null,stale:false,missing:false};const self=selves.find(s=>s.id===a.selfId)??null;const missing=!self,stale=missing||self!.version!==a.selfVersion||(self!.lifecycleVersion??0)!==a.lifecycleVersion;return{linked:true as const,self,stale,missing};}
