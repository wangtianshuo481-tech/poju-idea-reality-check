// Where a quoted piece is in one version of a student's work (续五, 2026-11-16): the paragraph and the sentence in it, or
// the row of a table, so a point of feedback can be found in the version it is about. Paragraphs are separated by blank
// lines (or are lines when there are none); a Markdown table's header and separator rows are not counted as rows.
// Matching ignores width (NFKC), spacing and case; a quote that is not in the text gives null. Pure: no I/O.
export type Pin={para:number;sentence:number|null;row:number|null};
const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const isTable=(l:string)=>/^\s*\|.*\|\s*$/.test(l);
const isSep=(l:string)=>/^\s*\|?[\s:|-]+\|?\s*$/.test(l)&&l.includes('-');
export function pinpoint(text:string|null|undefined,quote:string|null|undefined):Pin|null{
 const t=String(text??'').replace(/\r\n?/g,'\n');const q0=norm(String(quote??''));if(!t.trim()||q0.length<2)return null;
 // the quote, or its first 16 characters when the whole does not match (a quote cut by the reviewer)
 const want=norm(t).includes(q0)?q0:q0.slice(0,16);if(!norm(t).includes(want))return null;
 const lines=t.split('\n');
 // a table row first: the row whose text holds the quote
 let row=0;for(let i=0;i<lines.length;i++){const l=lines[i];if(!isTable(l))continue;
  const prevTable=i>0&&isTable(lines[i-1]);if(!prevTable)continue;// the header row
  if(isSep(l))continue;row++;if(norm(l).includes(want)){return{para:paraOf(t,i),sentence:null,row};}}
 const paras=(/\n\s*\n/.test(t)?t.split(/\n\s*\n/):t.split('\n')).map(x=>x.trim()).filter(Boolean);
 for(let p=0;p<paras.length;p++){if(!norm(paras[p]).includes(want))continue;
  const sentences=paras[p].split(/(?<=[。！？!?]|\.\s)/).map(x=>x.trim()).filter(Boolean);
  const s=sentences.findIndex(x=>norm(x).includes(want));
  return{para:p+1,sentence:s>=0?s+1:null,row:null};}
 // across two paragraphs: the paragraph where it starts
 for(let p=0;p<paras.length;p++)if(want.startsWith(norm(paras[p]).slice(-8))||norm(paras[p]).includes(want.slice(0,8)))return{para:p+1,sentence:null,row:null};
 return null;
}
/** the paragraph a line belongs to */
function paraOf(t:string,line:number){const lines=t.split('\n');if(!/\n\s*\n/.test(t))return lines.slice(0,line+1).filter(l=>l.trim()).length;
 let p=0;for(let i=0;i<=line;i++)if(lines[i].trim()&&(i===0||!lines[i-1].trim()))p++;return Math.max(1,p);}
