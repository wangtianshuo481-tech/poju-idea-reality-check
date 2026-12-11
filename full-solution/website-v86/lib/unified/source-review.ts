/** A declared reading language is metadata, never a translation or an inferred fact. */
export function sourceLanguageTag(value:unknown):string|null{
 if(typeof value!=='string'||!/^([a-z]{2,3})(-[a-z0-9]{2,8})*$/i.test(value.trim()))return null;
 try{return Intl.getCanonicalLocales(value.trim())[0]??null;}catch{return null;}
}
export const SOURCE_REVIEW_REQUEST='请依据本任务当前仍获准的资料重新核对来源变化。旧稿回合 ID：{messageId}。不读取或复述已失效的旧内容。逐项列出新依据、仍待核实的事项和建议更新的成果；先提供可审阅建议，不自动覆盖当前稿。';
export function sourceReviewRequest(messageId:string,localize?:(key:string,vars:{messageId:string})=>string){
 if(!/^[\w-]{1,100}$/.test(messageId))return null;
 return localize?localize(SOURCE_REVIEW_REQUEST,{messageId}):SOURCE_REVIEW_REQUEST.replace('{messageId}',messageId);
}
