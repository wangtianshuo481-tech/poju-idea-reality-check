import type {ReactNode} from 'react';
import type {PageI18n} from './poju/poju-api';

// Interface language: t() as the 破局AI shell registers it (registerPageI18n in components/poju/poju-api). This component
// is also used by the classic page and loaded on its own by tests, so it does not import it; there it shows the Chinese.
const t=(src:string)=>(globalThis as {__pojuI18n?:PageI18n}).__pojuI18n?.t(src)??src;

/** Only explicit web URLs become links; React still escapes every text node. */
function webHref(value:string):string|null{
  if(!/^https?:\/\//i.test(value)||/[\s\u0000-\u001f\u007f<>"'\\]/.test(value))return null;
  try{const url=new URL(value);return (url.protocol==='http:'||url.protocol==='https:')&&url.hostname?value:null;}catch{return null;}
}

function markdownLink(text:string,start:number){
  const image=text.startsWith('![',start),labelStart=start+(image?2:1);
  if(!image&&text[start]!=='[')return null;
  const labelEnd=text.indexOf('](',labelStart);
  if(labelEnd<0||/[\[\]\n]/.test(text.slice(labelStart,labelEnd)))return null;
  let depth=1,end=labelEnd+2;
  for(;end<text.length;end++){
    if(text[end]==='\\'){end++;continue;}
    if(text[end]==='(')depth++;
    if(text[end]===')'&&--depth===0)break;
  }
  return {image,label:text.slice(labelStart,labelEnd),destination:depth===0?text.slice(labelEnd+2,end):null,raw:text.slice(start,depth===0?end+1:text.length)};
}

function bareUrl(text:string,start:number):string|null{
  if(start>0&&!/[\s(（{“‘，。；：！？、]/u.test(text[start-1]))return null;
  const match=text.slice(start).match(/^https?:\/\/[^\s<>"'`\[\]]+/i);
  if(!match)return null;
  let value=match[0].replace(/[.,;:!?，。；：！？、]+$/u,'');
  while(value.endsWith(')')&&(value.match(/\)/g)?.length??0)>(value.match(/\(/g)?.length??0))value=value.slice(0,-1);
  return webHref(value);
}

/** A small presentation layer. The original answer stays unchanged in storage. */
function inline(text:string,keyPrefix:string,allowLinks=true):ReactNode[]{
  const nodes:ReactNode[]=[];let i=0,plain='';
  const flush=()=>{if(plain){nodes.push(plain);plain='';}};
  while(i<text.length){
    const key=`${keyPrefix}-${i}`,remaining=text.slice(i);
    const code=remaining.match(/^`([^`\n]+)`/),strong=remaining.match(/^\*\*([^*\n]+)\*\*/);
    if(code){flush();nodes.push(<code key={key}>{code[1]}</code>);i+=code[0].length;continue;}
    if(strong){flush();nodes.push(<strong key={key}>{inline(strong[1],key,allowLinks)}</strong>);i+=strong[0].length;continue;}
    const link=markdownLink(text,i);
    if(link){
      const href=!link.image&&link.label.trim()&&link.destination!==null&&allowLinks?webHref(link.destination):null;
      flush();nodes.push(href?<a key={key} href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{inline(link.label,key,false)}</a>:link.raw);i+=link.raw.length;continue;
    }
    // HTML-looking tags and image syntax stay literal, including URLs inside them.
    if(text[i]==='<'&&/^<[\w/!?]/.test(remaining)){
      const end=text.indexOf('>',i),raw=text.slice(i,end<0?text.length:end+1);plain+=raw;i+=raw.length;continue;
    }
    const href=allowLinks?bareUrl(text,i):null;
    if(href){flush();nodes.push(<a key={key} href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{href}</a>);i+=href.length;continue;}
    plain+=text[i++];
  }
  flush();return nodes;
}

function tableRow(line:string):string[]|null{
  const cells:string[]=[];let cell='',code=false;const separators:number[]=[];
  for(let i=0;i<line.length;i++){
    const character=line[i];
    if(character==='\\'&&line[i+1]==='|'&&!code){cell+='|';i++;continue;}
    if(character==='`')code=!code;
    if(character==='|'&&!code){cells.push(cell.trim());cell='';separators.push(i);}else cell+=character;
  }
  if(!separators.length)return null;
  cells.push(cell.trim());
  if(!line.slice(0,separators[0]).trim())cells.shift();
  if(!line.slice(separators[separators.length-1]+1).trim())cells.pop();
  return cells.length>=2?cells:null;
}

function tableAt(lines:string[],index:number){
  const header=tableRow(lines[index]??''),delimiter=tableRow(lines[index+1]??'');
  if(!header||!delimiter||header.length!==delimiter.length||!delimiter.every(cell=>/^:?-{3,}:?$/.test(cell)))return null;
  const align=delimiter.map(cell=>cell.startsWith(':')&&cell.endsWith(':')?'center' as const:cell.endsWith(':')?'right' as const:'left' as const);
  return {header,align};
}

const heading=(line:string)=>line.match(/^ {0,3}(#{1,6})\s+(.+)$/);
const unordered=(line:string)=>line.match(/^ {0,3}[-*+]\s+(.+)$/);
const ordered=(line:string)=>line.match(/^ {0,3}(\d{1,6})[.)]\s+(.+)$/);
const fence=(line:string)=>{const match=line.match(/^ {0,3}(`{3,})([^`\s]*)\s*$/);return match?{marker:match[1],language:match[2]}:null;};
const startsBlock=(line:string)=>Boolean(heading(line)||unordered(line)||ordered(line)||fence(line));

/**
 * Supports a bounded text-formatting subset, tables and http(s) links. No HTML,
 * images or executable elements are created; rendering never fetches a URL.
 */
export function ResponseText({text}:{text:string}){
  const lines=text.replace(/\r\n?/g,'\n').split('\n'),blocks:ReactNode[]=[];
  let i=0;
  while(i<lines.length){
    if(!lines[i].trim()){i++;continue;}
    const blockKey=`answer-${i}`,code=fence(lines[i]);
    if(code){
      const raw:string[]=[];i++;
      while(i<lines.length&&!new RegExp('^ {0,3}`{'+code.marker.length+',}\\s*$').test(lines[i]))raw.push(lines[i++]);
      if(i<lines.length)i++;
      // A language marker is a label only; it never becomes an HTML attribute.
      const label=/^[\w+-]{1,24}$/.test(code.language)?code.language:'';
      blocks.push(<div className="response-code" key={blockKey}>{label&&<span className="response-code-language">{label}</span>}<pre><code>{raw.join('\n')}</code></pre></div>);
      continue;
    }
    const table=tableAt(lines,i);
    if(table){
      const rows:ReactNode[]=[];i+=2;
      while(i<lines.length&&lines[i].trim()){
        const row=tableRow(lines[i]);if(!row||row.length!==table.header.length)break;
        rows.push(<tr key={`row-${i}`}>{row.map((cell,column)=><td key={column} style={{textAlign:table.align[column]}}>{inline(cell,`cell-${i}-${column}`)}</td>)}</tr>);i++;
      }
      blocks.push(<div className="response-table-scroll" key={blockKey} role="region" aria-label={t('回答表格')} tabIndex={0}><table><thead><tr>{table.header.map((cell,column)=><th key={column} scope="col" style={{textAlign:table.align[column]}}>{inline(cell,`${blockKey}-head-${column}`)}</th>)}</tr></thead><tbody>{rows}</tbody></table></div>);continue;
    }
    const title=heading(lines[i]);
    if(title){
      const content=inline(title[2],blockKey),level=Math.min(6,title[1].length+2);i++;
      blocks.push(level===3?<h3 key={blockKey}>{content}</h3>:level===4?<h4 key={blockKey}>{content}</h4>:level===5?<h5 key={blockKey}>{content}</h5>:<h6 key={blockKey}>{content}</h6>);
      continue;
    }
    if(unordered(lines[i])){
      const items:ReactNode[]=[];
      while(i<lines.length){const item=unordered(lines[i]);if(!item)break;items.push(<li key={`item-${i}`}>{inline(item[1],`item-${i}`)}</li>);i++;}
      blocks.push(<ul key={blockKey}>{items}</ul>);continue;
    }
    if(ordered(lines[i])){
      const items:ReactNode[]=[];const start=Number(ordered(lines[i])![1]);
      while(i<lines.length){const item=ordered(lines[i]);if(!item)break;items.push(<li key={`item-${i}`} value={Number(item[1])}>{inline(item[2],`item-${i}`)}</li>);i++;}
      blocks.push(<ol key={blockKey} start={start}>{items}</ol>);continue;
    }
    const paragraph:ReactNode[]=[];
    do{
      if(paragraph.length)paragraph.push(<br key={`break-${i}`}/>);
      paragraph.push(...inline(lines[i],`line-${i}`));i++;
    }while(i<lines.length&&lines[i].trim()&&!startsBlock(lines[i])&&!tableAt(lines,i));
    blocks.push(<p key={blockKey}>{paragraph}</p>);
  }
  return <div className="response-text">{blocks}</div>;
}
