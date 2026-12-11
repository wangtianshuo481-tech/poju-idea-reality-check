import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import ts from 'typescript';
import {unzipSync,strFromU8} from 'fflate';
const root=new URL('../../',import.meta.url),out=new URL('../../docs/evidence/B05/files/',import.meta.url);mkdirSync(out,{recursive:true});
const {renderExport,slidePages,exportFilename,exportBlocks,validateExport,wrapExportText}=await import('../../lib/file-export.ts');
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;},eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},reject=async(fn,pattern)=>{await assert.rejects(fn,pattern);checks++;};
const hash=s=>createHash('sha256').update(s).digest('hex'),snap=(text,title='合成测试 成果交付 Chinese English 2026')=>({title,text,revisionId:'synthetic-revision-one',revisionNumber:2,contentHash:hash(text)}),font=readFileSync(new URL('public/fonts/NotoSansSC-Regular.ttf',root)),fontBytes=async()=>font.buffer.slice(font.byteOffset,font.byteOffset+font.byteLength);
const sample=snap('# 申请准备与学习指导\n这是用户自己修改并保存的原文：仍在考虑，尚未决定。English & <special> "quotes"。\n\n## 可执行步骤\n- 保留真实条件，不虚构经历。\n- Mixed 中文与 English；数字 12345。\n3. 先核对资料。\n4. 再决定是否提交。\n\n| 名称 | 数值 |\n| --- | --- |\n| 原文 | 2 |\n公式：$E=mc^2$；图片链接：![说明](https://example.test/image.png)\n```js\nconst value = "原样保留 & < >";\n```\n尾部核对标记 END-短稿。');
const para='研究指导仅讨论学习路径。学生仍在比较现实中的选择，新的信息可能改变安排。我们保留原有事实、限制和资料来源。Mixed English paragraph: preserve user edits, citations [1], punctuation & numbers 2026. ';
const long=snap('# 长报告首部核对标记 START-LONG\n\n'+Array.from({length:64},(_,i)=>`${i%16===0?"## 第"+(i+1)+"段研究准备\n":""}${para}\n- 核对本人条件，不把建议当作已经决定。\n`).join('')+'\n尾部核对标记 END-LONG。','合成测试 长报告 完整中文分页');ok(long.text.length<=12000);ok(long.text.length>10000);
for(const [name,s]of Object.entries({sample,long})){
 writeFileSync(new URL(name+'.source.json',out),JSON.stringify(s,null,2));
 for(const format of ['txt','docx','pdf','pptx']){
  const bytes=await renderExport(s,format,fontBytes);ok(bytes.length>0);writeFileSync(new URL(name+'.'+format,out),bytes);
  if(format==='txt')eq(new TextDecoder().decode(bytes),s.text,'Text is exact saved body, no metadata additions');
  if(format==='pdf')ok(new TextDecoder().decode(bytes.slice(0,5))==='%PDF-');
  if(format==='docx'||format==='pptx'){
   const entries=unzipSync(bytes);ok(!!entries['[Content_Types].xml'],'Real OOXML package');
   if(format==='docx'){const xml=strFromU8(entries['word/document.xml']);ok(xml.includes('<w:pStyle w:val="Title"'));ok(xml.includes('<w:numPr>'));ok(!Object.keys(entries).some(k=>k.includes('media/')&&!k.endsWith('/')),'No fabricated image');for(const b of exportBlocks(s.text)){const escaped=b.text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');ok(!b.text||xml.includes(escaped),'Every source block survives DOCX');}}
   else{const slides=Object.keys(entries).filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k));eq(slides.length,slidePages(s).length,'All pages are actual slides');const xml=slides.map(k=>strFromU8(entries[k])).join('');ok(xml.includes('<p:sp>')&&xml.includes('<a:t>'),'Editable text shapes, not screenshots');ok(xml.includes(name==='long'?'END-LONG':'END-短稿'));ok(!Object.keys(entries).some(k=>k.includes('media/')&&!k.endsWith('/')),'No rasterized text');}
  }
 }
}
await reject(()=>renderExport({...sample,contentHash:'0'.repeat(64)},'docx',fontBytes),/指纹/);
await reject(()=>renderExport(snap('   '),'docx',fontBytes),/不完整/);
await reject(()=>renderExport(snap('无效\u0000内容'),'docx',fontBytes),/控制字符/);
await reject(()=>renderExport(snap('保留罕见字符🙂'),'pdf',fontBytes),/暂不支持.*🙂/);
await reject(()=>renderExport(sample,'pdf',async()=>new ArrayBuffer(2)),/字体文件不完整/);
await reject(()=>renderExport(sample,'pdf',async()=>new Uint8Array(2000).buffer),/字体无法使用/);
await reject(()=>renderExport(sample,'pdf',async()=>{throw Error('合成字体网络失败');}),/网络失败/);
const retried=await renderExport(sample,'pdf',fontBytes);ok(retried.length>1000,'Same saved revision can be retried without mutation/model');
for(const title of ['../CON:坏文件?*\\/名称.  ','含🙂字的正常文件名']){const name=exportFilename({...sample,title},'docx');ok(!/[<>:"/\\|?*]/.test(name));ok(name.endsWith('.docx'));ok(name.includes('第2版'));}
for(const content of ['# 一级\n## 二级\n### 三级','没有标题的完整长段落'.repeat(600),'# '+('超长标题内容'.repeat(800)),'- 列表\n1. 第一项\n2. 第二项']){const s=snap(content),pages=slidePages(s);ok(pages.every(p=>p.lines.length<=12));ok(pages.length>0);const actual=pages.flatMap(p=>p.lines).join('');for(const b of exportBlocks(content))if(b.text)ok((b.kind==='heading'&&Array.from(b.text).length<=70?pages.some(p=>p.heading===b.text):actual.includes(b.text)),'Slide packing preserves every block including consecutive/long headings');}
eq(wrapExportText('一二三四',2,s=>s.length),['一二','三四']);validateExport(sample);checks++;
const report={passed:true,checks,formats:['DOCX','PDF','PPTX','TXT'],realProviderCalls:0,productionWrites:0,scope:'Actual local product renderers and OOXML editability; Office/PDF visual conversion checked separately',fontSHA256:hash(font)};writeFileSync(new URL('../export-unit.json',out),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
