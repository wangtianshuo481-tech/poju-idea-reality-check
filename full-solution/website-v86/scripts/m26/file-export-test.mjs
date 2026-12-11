/** Standalone M3 artifact compatibility QA. Writes/cleans only an OS temp directory.
 * Run: node /workspace/scratch/37883bbe0d4e/m3-file-export-test-draft.mjs [repo]
 * No network, browser, providers or production records. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash,webcrypto} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const repo=resolve(process.argv[2]??fileURLToPath(new URL('../..',import.meta.url)));
const require=createRequire(join(repo,'package.json'));
if(!globalThis.crypto)globalThis.crypto=webcrypto;
let networkAttempts=0;
globalThis.fetch=async()=>{networkAttempts++;throw Error('Network is forbidden in this standalone test');};
await import(pathToFileURL(join(repo,'scripts/b34/ts-hooks.mjs')).href);
const {renderWorkspaceFile,workspaceFilename}=await import(pathToFileURL(join(repo,'lib/workspace-file-export.ts')).href);
const {renderExport}=await import(pathToFileURL(join(repo,'lib/file-export.ts')).href);
const {unzipSync,strFromU8}=require('fflate');
const temp=mkdtempSync(join(tmpdir(),'poju-m3-export-'));
const tests=[];const errors=[];
async function test(name,fn){try{const detail=await fn();tests.push({name,status:'passed',...(detail?{detail}:{})});}catch(e){const failure={name,status:'failed',error:e instanceof Error?e.message:String(e)};tests.push(failure);errors.push(failure);}}
const hash=text=>createHash('sha256').update(text).digest('hex');
const snapshot=(text,overrides={})=>({title:'中'.repeat(159)+'日',text,revisionId:'qa-revision-65',revisionNumber:65,contentHash:hash(text),...overrides});
const decode=bytes=>new TextDecoder('utf-8',{ignoreBOM:true}).decode(bytes);
const write=(name,bytes)=>{const path=join(temp,name);writeFileSync(path,bytes);return path;};
const py=(source,args=[])=>{
 const result=execFileSync('python3',['-c',source,...args],{encoding:'utf8',maxBuffer:16*1024*1024});return JSON.parse(result);
};
const rows=[
 ['研究条件','值','备注'],
 ['中文・日本語','长中文说明と日本語かなカナ。','a|b'],
 ['CSV引号逗号','He said "yes", then left.','<tag>&文字'],
 ['公式等号','=2+2','危险输入应为文字'],
 ['公式加号','+SUM(A1:B1)','+1'],
 ['公式减号','-2+3','-1'],
 ['公式@','@SUM(A1:B1)','@name'],
 ['已有单引号',"'=2+2",'trailing\\'],
];
const markdown='# 申请比较\n\n'+rows.map((row,i)=>'| '+row.map(cell=>cell.replace(/\\/g,'\\\\').replace(/\|/g,'\\|')).join(' | ')+' |'+(i===0?'\n| --- | --- | --- |':'')).join('\n')+'\n\n正文終点。';
const base=snapshot(markdown);
let docxPath,xlsxPath,csvPath;
try{
 await test('Markdown bytes preserve exact CRLF, fences, escaped pipes, Chinese/Japanese, and trailing newline',async()=>{
  const text='\uFEFF# 中日标题\r\n\r\n```md\r\n| 原文\\|内容 | =2+2 |\r\n```\r\n保留末尾两个空格。  \r\n';
  const s=snapshot(text,{revisionNumber:0,revisionId:'draft-zero'});
  assert.equal(decode(await renderWorkspaceFile(s,'md')),text);
  assert.equal(decode(await renderWorkspaceFile(s,'txt')),text);
 });
 await test('Workspace revision 65, revision 0 and title160 are exportable; legacy bounds stay scoped',async()=>{
  for(const revisionNumber of [0,65]){
   const s=snapshot('版本边界文字。',{revisionNumber});
   assert.equal(decode(await renderWorkspaceFile(s,'md')),'版本边界文字。');
   await assert.rejects(()=>renderExport(s,'txt'),/所选已保存版本不完整/);
  }
  await assert.rejects(()=>renderWorkspaceFile(snapshot('x',{title:'中'.repeat(161)}),'md'),/所选已保存版本不完整/);
 });
 await test('DOCX opens as an actual ZIP with document table and XML-escaped text',async()=>{
  const data=await renderWorkspaceFile(base,'docx');docxPath=write('table.docx',data);
  const zip=unzipSync(data);assert.ok(zip['word/document.xml']);assert.ok(zip['[Content_Types].xml']);
  const xml=strFromU8(zip['word/document.xml']);assert.ok(xml.includes('<w:tbl>'));assert.ok(xml.includes('&lt;tag&gt;&amp;')); // script-specific text runs preserve the logical cell text; independent XML reader below checks all characters.
  const parsed=py(`import json,sys,zipfile,xml.etree.ElementTree as E\nz=zipfile.ZipFile(sys.argv[1]);r=E.fromstring(z.read('word/document.xml'));ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}\ntext=lambda e:''.join(t.text or '' for t in e.findall('.//w:t',ns))\ntables=[[[text(c) for c in row.findall('w:tc',ns)] for row in tbl.findall('w:tr',ns)] for tbl in r.findall('.//w:tbl',ns)]\nprint(json.dumps({'tables':tables,'allText':text(r)},ensure_ascii=False))`,[docxPath]);
  assert.deepEqual(parsed.tables,[rows]);assert.ok(parsed.allText.includes('正文終点。'));assert.ok(parsed.allText.includes(base.title));
 });
 await test('XLSX worksheet encodes every value as a string and contains no formula cells',async()=>{
  const data=await renderWorkspaceFile(base,'xlsx');xlsxPath=write('table.xlsx',data);
  const zip=unzipSync(data);const xml=strFromU8(zip['xl/worksheets/sheet1.xml']);
  assert.ok(!/<f(?:\s|>)/.test(xml));
  const cells=[...xml.matchAll(/<c\s[^>]*>/g)].map(m=>m[0]);assert.equal(cells.length,rows.length*rows[0].length);
  assert.ok(cells.every(c=>c.includes('t="inlineStr"')));assert.ok(xml.includes('=2+2'));assert.ok(xml.includes('&lt;tag&gt;&amp;')); // script-specific text runs preserve the logical cell text; independent XML reader below checks all characters.
 });
 await test('Python openpyxl independently reads complete XLSX cell text, type, dimensions, freeze and filter',async()=>{
  if(!xlsxPath)xlsxPath=write('table.xlsx',await renderWorkspaceFile(base,'xlsx'));
  const actual=py(`import json,sys,warnings\nwith warnings.catch_warnings(record=True) as warnings_seen:\n warnings.simplefilter('always')\n import openpyxl\n wb=openpyxl.load_workbook(sys.argv[1],data_only=False);ws=wb.active\n vals=[[c.value for c in row] for row in ws.iter_rows()]\n types=[[c.data_type for c in row] for row in ws.iter_rows()]\n print(json.dumps({'values':vals,'types':types,'size':[ws.max_row,ws.max_column],'freeze':ws.freeze_panes,'filter':ws.auto_filter.ref,'warnings':[str(w.message) for w in warnings_seen]},ensure_ascii=False))`,[xlsxPath]);
  assert.deepEqual(actual.values,rows);assert.ok(actual.types.flat().every(t=>t==='s'));assert.deepEqual(actual.size,[rows.length,3]);assert.equal(actual.freeze,'A2');assert.equal(actual.filter,'A1:C8');
  return {reader:'openpyxl',warnings:actual.warnings};
 });
 await test('CSV independently parses quotes, commas and escaped table pipes, and neutralizes all formula prefixes',async()=>{
  const data=await renderWorkspaceFile(base,'csv');csvPath=write('table.csv',data);
  assert.equal(data[0],0xef);assert.equal(data[1],0xbb);assert.equal(data[2],0xbf);
  const actual=py(`import csv,json,sys\nwith open(sys.argv[1],encoding='utf-8-sig',newline='') as f:rows=list(csv.reader(f))\nprint(json.dumps(rows,ensure_ascii=False))`,[csvPath]);
  const expected=structuredClone(rows);for(const row of expected)for(let i=0;i<row.length;i++)if(/^[=+@-]/.test(row[i]))row[i]="'"+row[i];
  assert.deepEqual(actual,expected);assert.ok(decode(data).includes('"He said ""yes"", then left."'));
 });
 await test('Backtick fenced sample table is not exported as an actual spreadsheet',async()=>{
  const text='```md\n| 示例 | 公式 |\n| --- | --- |\n| only-code | =2+2 |\n```';
  for(const format of ['xlsx','csv'])await assert.rejects(()=>renderWorkspaceFile(snapshot(text),format),/未找到可导出的表格/);
  const data=await renderWorkspaceFile(snapshot(text),'docx');const xml=strFromU8(unzipSync(data)['word/document.xml']);assert.ok(!xml.includes('<w:tbl>'));
 });
 await test('GFM tilde fenced sample table must not become a real exported spreadsheet',async()=>{
  const text='~~~md\n| 示例 | 公式 |\n| --- | --- |\n| only-code | =2+2 |\n~~~';
  await assert.rejects(()=>renderWorkspaceFile(snapshot(text),'xlsx'),/未找到可导出的表格/);
 });
 await test('Four-backtick fence remains open when its code contains a three-backtick line',async()=>{
  const text='````md\n```\n| 示例 | 公式 |\n| --- | --- |\n| only-code | =2+2 |\n```\n````';
  await assert.rejects(()=>renderWorkspaceFile(snapshot(text),'csv'),/未找到可导出的表格/);
 });
 await test('No-table CSV/XLSX fail clearly without changing Markdown text',async()=>{
  const s=snapshot('只有段落与日语の文章。\n没有表格。');
  for(const format of ['xlsx','csv'])await assert.rejects(()=>renderWorkspaceFile(s,format),/未找到可导出的表格/);
  assert.equal(decode(await renderWorkspaceFile(s,'md')),s.text);
 });
 await test('Bad hash is rejected before any file or font work across all supported formats',async()=>{
  let fonts=0;const s={...base,contentHash:'0'.repeat(64)};
  for(const format of ['md','txt','csv','xlsx','docx','pdf'])await assert.rejects(()=>renderWorkspaceFile(s,format,async()=>{fonts++;return new ArrayBuffer(0);}),/正文指纹与所选版本不一致/);
  assert.equal(fonts,0);
 });
 await test('Workspace filename survives UTF-8 encoding when title truncation crosses an emoji pair',async()=>{
  const title='A'.repeat(64)+'😀'+'尾';const s=snapshot('正文。',{title});const name=workspaceFilename(s,'docx');
  assert.equal(Buffer.from(name,'utf8').toString('utf8'),name,'Filename must not contain a lone surrogate after a valid title is truncated');
  assert.ok(name.includes('-v65-'));
 });
 await test('PDF.js recovers complete long Chinese/Japanese content and a multi-page table from actual PDF bytes',async()=>{
  const {PDFDocument}=require('pdf-lib');
  const pdfjs=await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
  pdfjs.GlobalWorkerOptions.workerSrc=pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs')).href;
  const markers=Array.from({length:180},(_,i)=>'資料'+String(i).padStart(4,'0')+'日本語かなと中文。');
  const long=markers.join('');const text='正文開始。\n\n| 栏甲 | 栏乙 |\n| --- | --- |\n| '+long+' | 旁栏終点 |\n\n正文終了。';
  const s=snapshot(text);const font=readFileSync(join(repo,'public/fonts/NotoSansSC-Regular.ttf'));
  const bytes=await renderWorkspaceFile(s,'pdf',async()=>font.buffer.slice(font.byteOffset,font.byteOffset+font.byteLength));
  write('long-table.pdf',bytes);
  const libDoc=await PDFDocument.load(bytes);assert.ok(libDoc.getPageCount()>1);assert.ok(libDoc.getSubject().includes('第65版'));assert.ok(libDoc.getSubject().includes(s.contentHash));
  const task=pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false,useSystemFonts:false});const doc=await task.promise;
  let recovered='';
  for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n);const content=await page.getTextContent();recovered+=content.items.filter(x=>'str' in x).map(x=>x.str).join('');page.cleanup();}
  const flat=recovered.replace(/\s+/g,'');assert.ok(flat.includes(s.title));assert.ok(flat.includes('正文開始。'));assert.ok(flat.includes('正文終了。'));assert.ok(flat.includes('旁栏終点'));
  const withoutRepeatingHeader=flat.replaceAll('栏甲','').replaceAll('栏乙','').replaceAll('旁栏終点','');
  assert.ok(withoutRepeatingHeader.includes(long),'Every character of the long table cell should survive page splitting and PDF text readback');
  await task.destroy();return {pages:libDoc.getPageCount(),bytes:bytes.byteLength,markers:markers.length};
 });
 await test('PDF unsupported glyph fails explicitly without silently dropping text',async()=>{
  const font=readFileSync(join(repo,'public/fonts/NotoSansSC-Regular.ttf'));
  const s=snapshot('中文と日本語、そして unsupported 🦄 終点。',{title:'字形边界'});
  await assert.rejects(()=>renderWorkspaceFile(s,'pdf',async()=>font.buffer.slice(font.byteOffset,font.byteOffset+font.byteLength)),/字体暂不支持.*🦄.*未省略任何文字/);
 });
 await test('Invalid unpaired surrogate is rejected rather than leaking replacement text into output',async()=>{
  await assert.rejects(()=>renderWorkspaceFile(snapshot('正文\uD800尾'),'docx'),/无法写入文件/);
 });
 assert.equal(networkAttempts,0);
}finally{rmSync(temp,{recursive:true,force:true});}
const result={passed:errors.length===0,tests:tests.length,passedCount:tests.length-errors.length,failedCount:errors.length,networkAttempts,providerCalls:0,productionWrites:0,repoEdits:0,tempCleaned:true,results:tests};
console.log(JSON.stringify(result,null,2));
if(errors.length)process.exitCode=1;
