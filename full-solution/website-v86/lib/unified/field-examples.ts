// 主线 (2026-11-17): the parts of a contact email a student edits one by one, and an example beside each part (the
// method's own example email cut into its parts; the people and the lab in it are examples). Kept apart from the method
// catalogue so the page can show the examples without loading the whole catalogue. Pure.
export type FieldLang='zh'|'ja'|'en';
const asLang=(l:string):FieldLang=>l==='ja'||l==='en'?l:'zh';
/** The hand-in of 研究室联系邮件: subject, salutation, self-introduction, research fit, one question, closing, and the
 *  official facts it quotes with their sources (the program looks each quote up in the task's materials). */
export const EMAIL_FIELDS:Record<FieldLang,string[]>={
 zh:['邮件主题','称呼','自我介绍','研究契合点','具体问题','结尾与署名','引用的校方事实与出处'],
 ja:['件名','宛名','自己紹介','研究との接点','具体的な質問','結びと署名','引用した大学の事実と出典'],
 en:['Subject','Salutation','Self-introduction','Research fit','One specific question','Closing and signature','Official facts quoted, with sources'],
};
const JA_EMAIL=['修士進学に向けた研究室見学のご相談','田中先生','初めてご連絡いたします。林と申します。学部で薄膜光センサーを試作し、膜厚が応答時間に与える影響を測定しました。',
 '研究室の公開ページで光検出器の薄膜評価に関する研究を拝見し、測定方法について学びたいと考えております。','修士課程への出願を検討するにあたり、研究室見学についてご相談してもよろしいでしょうか。',
 'お忙しいところ恐れ入りますが、よろしくお願いいたします。\n林'];
const EXAMPLES:Record<string,Record<FieldLang,string[]>>={
 'lab-outreach':{
  zh:[...JA_EMAIL,'「光検出器の薄膜評価」— 出处：研究室页面（已按链接导入资料）'],
  ja:[...JA_EMAIL,'「光検出器の薄膜評価」— 出典：研究室ページ（リンクから資料に取り込み済み）'],
  en:['Visiting your lab before applying for a master’s','Dear Professor Tanaka,','My name is Lin. As an undergraduate I built a thin-film photosensor and measured how film thickness affects response time.',
   'Your lab’s public page describes work on evaluating thin films for photodetectors, and I would like to learn your measurement methods.','As I consider applying to the master’s programme, may I ask whether a lab visit would be possible?',
   'Thank you for your time.\nLin','“光検出器の薄膜評価” — source: the lab page (imported from its link)'],
 },
};
const FIELDS:Record<string,Record<FieldLang,string[]>>={'lab-outreach':EMAIL_FIELDS};
/** The example for one part of a method's hand-in (the field named in any language), in the page language; or null. */
export function fieldExample(methodId:string|null|undefined,field:string,lang:string='zh'):string|null{
 const ex=methodId?EXAMPLES[methodId]:null,fs=methodId?FIELDS[methodId]:null;if(!ex||!fs)return null;
 for(const l of ['zh','ja','en'] as FieldLang[]){const i=fs[l].indexOf(field);if(i>=0)return ex[asLang(lang)][i]??null;}
 return null;
}
/** The email as one text (subject line, then the body parts in order), from a version's fields named in any language. */
export function emailText(fields:Record<string,string>):{subject:string;body:string}|null{
 // the parts of this email, not only its subject (an email of the earlier four parts — 邮件主题, 称呼, 正文, 发送前待核对 —
 // shares the subject's name; it is not this email: null, and the export lists its fields as written)
 for(const l of ['zh','ja','en'] as FieldLang[]){const f=EMAIL_FIELDS[l];if(!(f[0] in fields)||!(f[2] in fields))continue;
  const v=(i:number)=>String(fields[f[i]]??'').trim();
  return{subject:v(0),body:[v(1),v(2),v(3),v(4),v(5)].filter(Boolean).join('\n\n')};}
 return null;
}

/** Read the structure of a complete template-shaped draft. Preserve unfamiliar layouts for the writer to place. */
export function outreachDraftFields(text:string,fields:readonly string[]):Record<string,string>|null{
 const known=Object.values(EMAIL_FIELDS).some(parts=>parts.length===fields.length&&parts.every((k,i)=>k===fields[i]));
 if(!known)return null;
 const lines=text.trim().replace(/\r\n?/g,'\n').split('\n');
 const subject=lines.shift()?.match(/^(?:件名|邮件主题|主题|subject)\s*[:：]\s*(.+)$/i)?.[1];
 const blocks=lines.join('\n').trim().split(/\n[^\S\n]*\n+/);
 if(!subject||blocks.length!==5)return null;
 if(!/^(?:dear\s.+|[^\n]{1,120}(?:先生|様|さま|御中|老师|教授)[。、，,:：]?)$/i.test(blocks[0].trim()))return null;
 if(!/[?？]|伺|でしょうか|できますか|ご相談|can (?:i|we)\b|may (?:i|we)\b/i.test(blocks[3]))return null;
 if(!/よろしく|敬具|ありがとう|致谢|感谢|此致|thank you|regards|sincerely/i.test(blocks[4]))return null;
 const parts=[subject,...blocks];
 if(parts.some(p=>!p.trim()||p.length>8000))return null;
 return Object.fromEntries(parts.map((p,i)=>[fields[i],p.trim()]));
}
