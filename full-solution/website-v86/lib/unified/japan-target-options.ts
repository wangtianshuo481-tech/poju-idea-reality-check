export type TargetContentLanguage='zh'|'ja'|'en';
export type TargetField='term'|'degree'|'direction'|'category';
export const JAPAN_TARGET_FIELDS={
 zh:['入学年月','学位','研究方向','选拔类别'],
 ja:['入学時期','課程','研究テーマ','選抜区分'],
 en:['Entry term','Degree','Research direction','Admission category'],
} as const;
export function targetContentLanguage(plan:{japan?:unknown},step:{kind?:string},fields:readonly string[]):TargetContentLanguage|null{
 if(!plan.japan||step.kind!=='prepare'||fields.length!==4)return null;
 return (Object.keys(JAPAN_TARGET_FIELDS) as TargetContentLanguage[]).find(lang=>JAPAN_TARGET_FIELDS[lang].every((field,i)=>field===fields[i]))??null;
}
export type TargetOption={id:string;label:string;values:Record<TargetContentLanguage,string>};
const option=(id:string,label:string,zh:string,ja:string,en:string):TargetOption=>({id,label,values:{zh,ja,en}});
export const UNKNOWN_TARGET:Record<TargetContentLanguage,string>={zh:'不确定',ja:'未定',en:'unsure'};
export const TARGET_OPTIONS:Record<Exclude<TargetField,'term'>,readonly TargetOption[]>={
 degree:[
  option('master','硕士','硕士','修士','Master’s'),
  option('doctor','博士','博士','博士','Doctoral'),
  option('research','研究生（非学位）','研究生（非学位）','研究生（非学位）','Research student (non-degree)'),
  option('professional','专业学位','专业学位','専門職学位','Professional degree'),
 ],
 category:[
  option('general','普通选拔','一般选拔','一般選抜','General selection'),
  option('international','留学生特别选拔','留学生特别选拔','留学生特別選抜','International student selection'),
  option('working','社会人选拔','社会人选拔','社会人選抜','Working adult'),
  option('recommendation','推荐选拔','推荐选拔','推薦選抜','Recommendation'),
 ],
 direction:[
  option('optics','光学与电子','光学与电子','光学・電子','Optics and electronics'),
  option('materials','材料与物性','材料与物性','材料・物性','Materials and condensed matter'),
  option('mechanical','机械与能源','机械与能源','機械・エネルギー','Mechanical engineering and energy'),
  option('civil','土木与建筑','土木与建筑','土木・建築','Civil engineering and architecture'),
  option('computing','计算机与信息','计算机与信息','コンピュータ・情報','Computing and information'),
  option('chemistry','化学与环境','化学与环境','化学・環境','Chemistry and environment'),
  option('life','生命科学与医学','生命科学与医学','生命科学・医学','Life sciences and medicine'),
  option('humanities','人文与社会科学','人文与社会科学','人文・社会科学','Humanities and social sciences'),
  option('business','商学与管理','商学与管理','商学・経営','Business and management'),
  option('arts','艺术与设计','艺术与设计','芸術・デザイン','Arts and design'),
 ],
};
export function targetOptionId(field:Exclude<TargetField,'term'>,value:string,lang:TargetContentLanguage):string{
 if(!value)return '';
 if(Object.values(UNKNOWN_TARGET).includes(value))return 'unsure';
 return TARGET_OPTIONS[field].find(option=>Object.values(option.values).includes(value))?.id??'other';
}
/** UI labels may change language; a selected value always belongs to the existing plan's field language. */
export function targetOptionValue(field:Exclude<TargetField,'term'>,id:string,lang:TargetContentLanguage):string|null{
 if(id==='')return '';
 if(id==='unsure')return UNKNOWN_TARGET[lang];
 return TARGET_OPTIONS[field].find(option=>option.id===id)?.values[lang]??null;
}
export function entryTermParts(value:string,lang:TargetContentLanguage):{year:string;month:string}{
 if(!value)return {year:'',month:''};
 if(Object.values(UNKNOWN_TARGET).includes(value))return {year:'unsure',month:'unsure'};
 const full=value.match(/^(\d{4})(?:年(\d{1,2})月|-(\d{2}))$/);
 if(full){const month=Number(full[2]??full[3]);if(month>=1&&month<=12)return {year:full[1],month:String(month)};}
 const year=value.match(/^(\d{4})(?:年)?$/);if(year)return {year:year[1],month:''};
 return {year:'other',month:''};
}
/** Only called by an explicit selection. Parsing or changing the interface language never rewrites stored work. */
export function entryTermValue(year:string,month:string,lang:TargetContentLanguage):string|null{
 if(year==='unsure'||month==='unsure')return UNKNOWN_TARGET[lang];
 if(year==='')return '';
 if(!/^\d{4}$/.test(year))return null;
 if(month==='')return lang==='en'?year:year+'年';
 if(!/^(?:[1-9]|1[0-2])$/.test(month))return null;
 return lang==='en'?year+'-'+month.padStart(2,'0'):year+'年'+month+'月';
}
export function entryYears(currentYear:number,existingYear:string):string[]{
 const years=Array.from({length:11},(_,i)=>String(currentYear+i));
 if(/^\d{4}$/.test(existingYear)&&!years.includes(existingYear))years.unshift(existingYear);
 return years;
}
