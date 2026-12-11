/** Only the unchanged platform's second university application step gets the source-led UI. */
export const JAPAN_SOURCE_FIELDS={
 zh:['读到的原件（链接或文件）','原件的年度和选拔类别','从原件核对到的要求'],
 ja:['読んだ原本（URL・ファイル）','原本の年度と選抜区分','原本で確認した要件'],
 en:['Official document read (link or file)','Its year and admission category','Requirements checked in it'],
} as const;
type SourceStep={origin?:string;kind?:string;ref?:{skillVersionId?:string|null};methodRef?:{id:string;step:number}|null;revisedFrom?:unknown;artifact?:{fields?:readonly string[]}};
export function japanSourceStepLanguage(plan:{japan?:unknown},step:SourceStep):'zh'|'ja'|'en'|null{
 if(!plan.japan||step.origin!=='method'||step.kind!=='prepare'||step.ref?.skillVersionId||step.methodRef?.id!=='japan-grad-application'||step.methodRef.step!==2||step.revisedFrom)return null;
 const fields=step.artifact?.fields??[];
 return(['zh','ja','en'] as const).find(lang=>fields.length===3&&JAPAN_SOURCE_FIELDS[lang].every((field,i)=>fields[i]===field))??null;
}
