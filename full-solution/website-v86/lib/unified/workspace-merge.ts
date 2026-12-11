/** Conservative three-way line merge. Overlapping edits stay visible until the person resolves them. */
type Hunk={start:number;end:number;lines:string[]};
function hunks(base:string[],next:string[]):Hunk[]{
 if(base.length*next.length>1_000_000){let start=0,end=base.length,last=next.length;while(start<end&&start<last&&base[start]===next[start])start++;while(end>start&&last>start&&base[end-1]===next[last-1]){end--;last--;}return start===end&&start===last?[]:[{start,end,lines:next.slice(start,last)}];}
 const width=next.length+1,grid=new Uint16Array((base.length+1)*width);
 for(let i=base.length-1;i>=0;i--)for(let j=next.length-1;j>=0;j--)grid[i*width+j]=base[i]===next[j]?grid[(i+1)*width+j+1]+1:Math.max(grid[(i+1)*width+j],grid[i*width+j+1]);
 const out:Hunk[]=[];let i=0,j=0,current:Hunk|null=null;
 const flush=()=>{if(current)out.push(current);current=null;};
 while(i<base.length||j<next.length){if(i<base.length&&j<next.length&&base[i]===next[j]){flush();i++;j++;continue;}current??={start:i,end:i,lines:[]};if(j<next.length&&(i===base.length||grid[i*width+j+1]>=grid[(i+1)*width+j]))current.lines.push(next[j++]);else{current.end=++i;}}
 flush();return out;
}
export function mergeWorkspaceDraft(base:string,local:string,current:string):{body:string;conflicts:boolean}{
 if(local===base||local===current)return{body:current,conflicts:false};if(current===base)return{body:local,conflicts:false};
 const lines=base.split('\n'),left=hunks(lines,local.split('\n')),right=hunks(lines,current.split('\n'));
 const overlap=left.some(a=>right.some(b=>a.start<=b.end&&b.start<=a.end&&JSON.stringify(a)!==JSON.stringify(b)));
 if(overlap)return{body:'<<<<<<< LOCAL\n'+local+'\n=======\n'+current+'\n>>>>>>> CURRENT',conflicts:true};
 const edits=[...new Map([...left,...right].map(h=>[JSON.stringify(h),h])).values()].sort((a,b)=>b.start-a.start);
 for(const h of edits)lines.splice(h.start,h.end-h.start,...h.lines);return{body:lines.join('\n'),conflicts:false};
}
export const unresolvedWorkspaceMerge=(body:string)=>/^<<<<<<< LOCAL$|^=======$|^>>>>>>> CURRENT$/m.test(body);
