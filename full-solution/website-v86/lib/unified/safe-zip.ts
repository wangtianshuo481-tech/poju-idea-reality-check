// Reading an uploaded skill package (.zip) without trusting it (2026-11-12). The central directory is checked before
// anything is decompressed: path traversal, absolute or drive paths, backslashes, symbolic links, encryption, too many
// files, unknown file types and declared sizes. Each entry is then inflated as a stream and stopped at its limit, so a
// header that lies about its size cannot become a decompression bomb. Nothing inside is executed or installed.
import {Inflate,zipSync,strToU8} from 'fflate';

export const ZIP_LIMITS={maxFiles:64,maxEntryBytes:1_000_000,maxTotalBytes:4_000_000,maxRatio:200,maxZipBytes:2_000_000};
// 2026-11-16: .html too (a Methodlet package's offline lesson page): read as text only — never rendered, served or run
const ALLOWED=/\.(md|json|txt|csv|html?)$/i;
export type ZipReject={code:'zip_too_large'|'zip_corrupt'|'zip_too_many_files'|'zip_path'|'zip_symlink'|'zip_encrypted'|'zip_type'|'zip_bomb'|'zip_method';name?:string;detail:string};
export class ZipError extends Error{reject:ZipReject;constructor(reject:ZipReject){super(reject.detail);this.reject=reject;}}

type Entry={name:string;method:number;flags:number;csize:number;usize:number;offset:number;mode:number};
function u16(b:Uint8Array,i:number){return b[i]|b[i+1]<<8;}
function u32(b:Uint8Array,i:number){return (b[i]|b[i+1]<<8|b[i+2]<<16|b[i+3]<<24)>>>0;}

function central(b:Uint8Array):Entry[]{
 let eocd=-1;for(let i=b.length-22;i>=Math.max(0,b.length-22-65535);i--)if(u32(b,i)===0x06054b50){eocd=i;break;}
 if(eocd<0)throw new ZipError({code:'zip_corrupt',detail:'不是有效的 ZIP 文件。'});
 const count=u16(b,eocd+10),start=u32(b,eocd+16);
 if(count>ZIP_LIMITS.maxFiles)throw new ZipError({code:'zip_too_many_files',detail:`文件数 ${count} 超过上限 ${ZIP_LIMITS.maxFiles}。`});
 const out:Entry[]=[];let p=start;
 for(let i=0;i<count;i++){
  if(p+46>b.length||u32(b,p)!==0x02014b50)throw new ZipError({code:'zip_corrupt',detail:'ZIP 目录损坏。'});
  const flags=u16(b,p+8),method=u16(b,p+10),csize=u32(b,p+20),usize=u32(b,p+24),nlen=u16(b,p+28),xlen=u16(b,p+30),clen=u16(b,p+32),attr=u32(b,p+38),offset=u32(b,p+42);
  const name=new TextDecoder('utf-8',{fatal:false}).decode(b.subarray(p+46,p+46+nlen));
  out.push({name,method,flags,csize,usize,offset,mode:attr>>>16});p+=46+nlen+xlen+clen;
 }
 return out;
}
export function checkName(name:string):string|null{
 if(!name||name.includes('\0'))return '空文件名或含非法字符';
 if(name.includes('\\'))return '路径里有反斜杠';
 if(name.startsWith('/')||/^[A-Za-z]:/.test(name))return '绝对路径';
 if(name.split('/').some(s=>s==='..'))return '路径跳出了包目录';
 if(name.length>200)return '路径太长';
 return null;
}

/** Text files of a package, keyed by path. Directories are skipped; anything suspicious refuses the whole package. */
export function readPackage(bytes:Uint8Array):Record<string,string>{
 if(bytes.length>ZIP_LIMITS.maxZipBytes)throw new ZipError({code:'zip_too_large',detail:`压缩包超过 ${ZIP_LIMITS.maxZipBytes} 字节。`});
 const entries=central(bytes);let total=0;const files:Record<string,string>={};
 for(const e of entries){
  if(e.name.endsWith('/'))continue;
  const bad=checkName(e.name);if(bad)throw new ZipError({code:'zip_path',name:e.name,detail:`「${e.name}」的路径不允许：${bad}。`});
  if((e.mode&0o170000)===0o120000)throw new ZipError({code:'zip_symlink',name:e.name,detail:`「${e.name}」是符号链接。`});
  if(e.flags&1)throw new ZipError({code:'zip_encrypted',name:e.name,detail:`「${e.name}」已加密。`});
  if(!ALLOWED.test(e.name))throw new ZipError({code:'zip_type',name:e.name,detail:`「${e.name}」的类型不允许（只接受 .md、.json、.txt、.csv、.html）。`});
  if(e.method!==0&&e.method!==8)throw new ZipError({code:'zip_method',name:e.name,detail:`「${e.name}」的压缩方式不支持。`});
  if(e.usize>ZIP_LIMITS.maxEntryBytes||(e.csize>0&&e.usize/e.csize>ZIP_LIMITS.maxRatio))throw new ZipError({code:'zip_bomb',name:e.name,detail:`「${e.name}」解压后过大或压缩比异常。`});
  const lh=e.offset;if(lh+30>bytes.length||u32(bytes,lh)!==0x04034b50)throw new ZipError({code:'zip_corrupt',name:e.name,detail:'ZIP 文件头损坏。'});
  const data=bytes.subarray(lh+30+u16(bytes,lh+26)+u16(bytes,lh+28),lh+30+u16(bytes,lh+26)+u16(bytes,lh+28)+e.csize);
  let out:Uint8Array;
  if(e.method===0)out=data;
  else{
   const chunks:Uint8Array[]=[];let size=0;
   const inf=new Inflate((c)=>{size+=c.length;if(size>ZIP_LIMITS.maxEntryBytes)throw new ZipError({code:'zip_bomb',name:e.name,detail:`「${e.name}」实际解压大小超过上限。`});chunks.push(c);});
   for(let i=0;i<data.length;i+=65536)inf.push(data.subarray(i,Math.min(data.length,i+65536)),i+65536>=data.length);
   out=new Uint8Array(size);let o=0;for(const c of chunks){out.set(c,o);o+=c.length;}
  }
  total+=out.length;if(total>ZIP_LIMITS.maxTotalBytes)throw new ZipError({code:'zip_bomb',detail:'解压后的总大小超过上限。'});
  files[e.name]=new TextDecoder().decode(out);
 }
 return files;
}

/** A package for export: SKILL.md, guidance.json, authorized references and tests. */
export function writePackage(files:Record<string,string>):Uint8Array{
 const z:Record<string,Uint8Array>={};for(const [k,v] of Object.entries(files)){if(checkName(k))throw new Error('bad export path '+k);z[k]=strToU8(v);}
 return zipSync(z,{level:6,mtime:new Date('2026-01-01T00:00:00Z')});
}
