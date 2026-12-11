// Lossless CSV/TSV matrix. A malformed quote or irregular width stays in the text editor.
export function tableGrid(text:string):{rows:string[][];lines:number[];problem:boolean}{
 if(!text.trim())return{rows:[],lines:[],problem:false};const src=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'),sep=(src.split('\n').find(l=>l.trim())??'').includes('\t')?'\t':',';
 const rows:string[][]=[],lines:number[]=[];let row:string[]=[],cell='',quoted=false,start=true,line=1,rowLine=1;
 const end=()=>{row.push(cell);rows.push(row);lines.push(rowLine);row=[];cell='';start=true;rowLine=line+1;};
 for(let i=0;i<src.length;i++){const ch=src[i];if(quoted){if(ch==='"'){if(src[i+1]==='"'){cell+='"';i++;}else quoted=false;}else{cell+=ch;if(ch==='\n')line++;}continue;}if(ch==='"'&&start){quoted=true;start=false;}else if(ch===sep){row.push(cell);cell='';start=true;}else if(ch==='\n'){end();line++;}else{cell+=ch;start=false;}}
 if(cell||row.length||!src.endsWith('\n'))end();
 return{rows,lines,problem:quoted||rows[0]?.some(c=>!c.trim())||rows.some(r=>r.length!==rows[0]?.length)||new Set(rows[0]).size!==rows[0]?.length};
}
export function gridText(rows:string[][]){return rows.map(row=>row.map(cell=>/[",\r\n]/.test(cell)?'"'+cell.replace(/"/g,'""')+'"':cell).join(',')).join('\n');}
