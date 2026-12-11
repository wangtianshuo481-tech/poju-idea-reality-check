import {z} from 'zod';
import type {RosterScope} from './ref-coverage';
import {canonicalJson} from './ref-library';

export const rosterName=(v:string)=>v.normalize('NFKC').toLowerCase().replace(/[\s\u3000]+/g,'');
export function publicRosterUrl(value:string){
 try{const u=new URL(value),h=u.hostname.toLowerCase();return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&!u.port&&
  !/^[\d.]+$|:|(^|\.)(localhost|local|internal|test|invalid)$/.test(h)&&h.includes('.');}catch{return false;}
}
export const rosterUrl=z.string().trim().max(1500).refine(publicRosterUrl);
const text=(n:number)=>z.string().trim().min(1).max(n);
const optionalText=(n:number)=>z.string().trim().max(n).default('');
export const rosterRowSchema=z.object({key:text(60),name:text(160),role:optionalText(120),unit:optionalText(240),url:z.union([rosterUrl,z.literal('')]).default(''),
 decision:z.enum(['auto','add','link','skip']).default('auto'),refId:optionalText(100),reason:optionalText(500)}).strict();
export const rosterInputSchema=z.object({schoolCode:z.string().regex(/^F\d{12}$/),unit:text(240),kind:z.enum(['faculty','lab']),
 source:z.object({title:text(240),url:rosterUrl,checkedOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict(),
 expected:z.number().int().min(1).max(100000).nullable(),rows:z.array(rosterRowSchema).min(1).max(300)}).strict();
export type RosterInput=z.infer<typeof rosterInputSchema>;
export type CurationCandidate={id:string;rev:number;name:string;unit:string;role:string;url:string};
export type CurationLine={key:string;name:string;status:'add'|'link'|'skip'|'resolve';refId:string|null;reason:'new'|'profile'|'chosen'|'skipped'|'ambiguous'|'duplicate'|'role'|'collision'|'evidence';candidates:CurationCandidate[]};
export type CurationPreview={input:RosterInput;school:{code:string;name:string;site:string};hash:string;lines:CurationLine[];
 counts:{listed:number;add:number;link:number;skip:number;resolve:number;available:number;missing:number|null};absent:CurationCandidate[];
 priorScope:{id:string;checkedOn:string;listed:number}|null;existingBatch:{id:string;state:string}|null};
export type CurationBatch={id:string;state:string;at:string;schoolCode:string;schoolName:string;unit:string;kind:'faculty'|'lab';source:RosterScope['source'];listed:number;added:number;linked:number;skipped:number};

/** Small, bounded RFC4180-style reader. Data stays literal; no formulas or links are executed. */
export function parseRosterText(source:string):z.input<typeof rosterRowSchema>[] {
 const text=source.replace(/^\uFEFF/,'');if(new TextEncoder().encode(text).length>512000)throw Error('file-size');
 const first=text.split(/\r?\n/,1)[0],delimiter=first.includes('\t')?'\t':',';
 const records:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(quoted)quoted=false;else if(!cell)quoted=true;else throw Error('csv');}
  else if(!quoted&&ch===delimiter){row.push(cell);cell='';}else if(!quoted&&(ch==='\n'||ch==='\r')){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))records.push(row);row=[];cell='';}
  else cell+=ch;if(records.length>301)throw Error('rows');}
 if(quoted)throw Error('csv');row.push(cell);if(row.some(x=>x.trim()))records.push(row);
 const headers=(records.shift()??[]).map(x=>x.trim());
 if(!headers.includes('name')||new Set(headers).size!==headers.length||headers.some(x=>!['name','role','unit','url'].includes(x)))throw Error('headers');
 if(!records.length||records.length>300||records.some(x=>x.length!==headers.length))throw Error('rows');
 return records.map((fields,i)=>({key:String(i+1),...Object.fromEntries(headers.map((h,j)=>[h,fields[j].trim()]))} as z.input<typeof rosterRowSchema>));
}
export const rosterTemplate='name,role,unit,url\r\n';
export function rosterInputFromScope(scope:RosterScope):RosterInput{return rosterInputSchema.parse({schoolCode:scope.schoolCode,unit:scope.unit,kind:scope.kind,
 source:scope.source,expected:scope.expected,rows:scope.entries.map((entry,i)=>({key:String(i+1),name:entry.name,role:entry.role??'',unit:entry.unit??'',url:entry.url??''}))});}
export function rosterInputKey(input:RosterInput){return canonicalJson(input);}
export function rosterCsv(lines:unknown[][]){return '\uFEFF'+lines.map(row=>row.map(value=>{let text=String(value??'');if(/^[=+\-@\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';}).join(',')).join('\r\n')+'\r\n';}
