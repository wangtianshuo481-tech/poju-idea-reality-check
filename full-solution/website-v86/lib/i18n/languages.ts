const definitions=[
 {id:'zh',label:'简体中文',english:'Chinese, Simplified',locale:'zh-CN',confirm:'待确认'},
 {id:'zh-Hant',label:'繁體中文',english:'Chinese, Traditional',locale:'zh-TW',confirm:'待確認'},
 {id:'en',label:'English',english:'English',locale:'en-US',confirm:'To confirm'},
 {id:'ja',label:'日本語',english:'Japanese',locale:'ja-JP',confirm:'要確認'},
 {id:'ar',label:'العربية',english:'Arabic',locale:'ar',confirm:'للتأكيد'},
 {id:'my',label:'မြန်မာ',english:'Burmese',locale:'my-MM',confirm:'အတည်ပြုရန်'},
 {id:'nl',label:'Nederlands',english:'Dutch',locale:'nl-NL',confirm:'Te bevestigen'},
 {id:'fil',label:'Filipino',english:'Filipino',locale:'fil-PH',confirm:'Kailangang kumpirmahin'},
 {id:'fr',label:'Français',english:'French',locale:'fr-FR',confirm:'À confirmer'},
 {id:'de',label:'Deutsch',english:'German',locale:'de-DE',confirm:'Zu bestätigen'},
 {id:'hi',label:'हिन्दी',english:'Hindi',locale:'hi-IN',confirm:'पुष्टि बाकी'},
 {id:'id',label:'Bahasa Indonesia',english:'Indonesian',locale:'id-ID',confirm:'Perlu dikonfirmasi'},
 {id:'it',label:'Italiano',english:'Italian',locale:'it-IT',confirm:'Da confermare'},
 {id:'ko',label:'한국어',english:'Korean',locale:'ko-KR',confirm:'확인 필요'},
 {id:'ms',label:'Bahasa Melayu',english:'Malay',locale:'ms-MY',confirm:'Perlu disahkan'},
 {id:'ne',label:'नेपाली',english:'Nepali',locale:'ne-NP',confirm:'पुष्टि गर्नुपर्ने'},
 {id:'pl',label:'Polski',english:'Polish',locale:'pl-PL',confirm:'Do potwierdzenia'},
 {id:'pt',label:'Português',english:'Portuguese',locale:'pt-BR',confirm:'A confirmar'},
 {id:'ru',label:'Русский',english:'Russian',locale:'ru-RU',confirm:'Требует подтверждения'},
 {id:'es',label:'Español',english:'Spanish',locale:'es',confirm:'Por confirmar'},
 {id:'th',label:'ไทย',english:'Thai',locale:'th-TH',confirm:'ต้องยืนยัน'},
 {id:'tr',label:'Türkçe',english:'Turkish',locale:'tr-TR',confirm:'Doğrulanacak'},
 {id:'uk',label:'Українська',english:'Ukrainian',locale:'uk-UA',confirm:'Потрібно підтвердити'},
 {id:'vi',label:'Tiếng Việt',english:'Vietnamese',locale:'vi-VN',confirm:'Cần xác nhận'},
] as const;

export type Lang=typeof definitions[number]['id'];
export type ContentLang='zh'|'en'|'ja';
export type ExtendedLang=Exclude<Lang,ContentLang>;
export type Language={id:Lang;label:string;english:string;html:string;locale:string;dir:'ltr'|'rtl';confirm:string};

export const LANGS:readonly Language[]=definitions.map(value=>({
 ...value,html:value.id==='zh'?'zh-CN':value.id,dir:value.id==='ar'?'rtl':'ltr',
}));

const byId=new Map(LANGS.map(value=>[value.id,value]));
export const isLang=(value:unknown):value is Lang=>typeof value==='string'&&byId.has(value as Lang);
export const isContentLang=(value:unknown):value is ContentLang=>value==='zh'||value==='en'||value==='ja';
export const getLanguage=(id:Lang)=>byId.get(id)!;
export const contentLanguage=(id:Lang):ContentLang=>isContentLang(id)?id:'en';

/** Browser preference only sets the starting language; the in-app menu retains explicit control. */
export function preferredInterfaceLanguage(preferences:readonly string[]):Lang{
 for(const value of preferences){
  if(typeof value!=='string')continue;
  const tag=value.toLowerCase().replaceAll('_','-'),base=tag.split('-')[0];
  if(base==='zh')return /(^|-)hans(-|$)/.test(tag)?'zh':/(^|-)(hant|tw|hk|mo)(-|$)/.test(tag)?'zh-Hant':'zh';
  if(base==='tl')return 'fil';
  const exact=LANGS.find(language=>language.id.toLowerCase()===tag);if(exact)return exact.id;
  if(isLang(base))return base;
 }
 return 'zh';
}

/** Authors and source documents can retain their own languages independently of the site interface. */
export const CONTENT_LANGS=LANGS.filter((language):language is Language&{id:ContentLang}=>isContentLang(language.id));
