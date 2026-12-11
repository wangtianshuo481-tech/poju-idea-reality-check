import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {unzipSync,strFromU8} from 'fflate';
import {drawnLogicalText,glyphInventory,docxParagraphs} from './export-proof.mjs';
const {renderWorkspaceFile}=await import('../../lib/workspace-file-export.ts');
const root=resolve(import.meta.dirname,'../..'),out=resolve(root,'../batch59-export-evidence');mkdirSync(out,{recursive:true});
let checks=0,loads=[];const ok=(v,label)=>{assert.ok(v,label);checks++;};
globalThis.fetch=async(path,options)=>{assert.ok(path.startsWith('/fonts/export/')&&!path.includes('..'));assert.equal(options.credentials,'same-origin');loads.push(path);return new Response(readFileSync(root+'/public'+path));};
const cases=[
 ['en','English draft','A short draft with reliable sources. Keep version 7 and cost 123.45.'],
 ['zh','中文稿件','这是一份中文稿件。保留原文、资料来源和版本 7。'],
 ['ja','日本語の原稿','これは日本語の原稿です。出典と保存した版を確かめます。光センサー 123。'],
 ['ar','مسودة عربية','هذا نص عربي لاختبار الاتجاه وحفظ الكلمات. مرحبا بالعالم 123.45 English https://example.com/a?x=123'],
 ['hi','हिन्दी दस्तावेज़','यह एक परीक्षण दस्तावेज़ है। नमस्ते दुनिया। संस्करण 7 और स्रोत सुरक्षित हैं।'],
 ['th','เอกสารภาษาไทย','นี่คือเอกสารทดสอบภาษาไทย เก็บข้อความต้นฉบับและแหล่งข้อมูล รุ่น 7'],
 ['my','မြန်မာစာ မူကြမ်း','ဤသည်မှာ မြန်မာစာ စမ်းသပ်ချက်ဖြစ်သည်။ မူရင်းစာသားနှင့် အချက်အလက်များကို ထိန်းသိမ်းပါ။'],
 ['ne','नेपाली मस्यौदा','यो नेपाली भाषाको परीक्षण हो। मूल पाठ र स्रोत सुरक्षित राख्नुहोस्। संस्करण 7।'],
 ['ko','한국어 초안','이 문서는 한국어 테스트입니다. 원문과 출처를 보존합니다. 버전 7을 확인하세요.'],
];
const result=[];
for(const [lang,title,text] of cases){const s={title,text,revisionId:'development-'+lang,revisionNumber:7,contentHash:createHash('sha256').update(text).digest('hex')};loads=[];
 const pdf=await renderWorkspaceFile(s,'pdf');writeFileSync(out+'/'+lang+'.pdf',pdf);ok(pdf.length<1500000,lang+' short PDF compact');
 const fonts=execFileSync('pdffonts',[out+'/'+lang+'.pdf'],{encoding:'utf8'});ok(!/no\s+no/.test(fonts),lang+' embedded fonts');
 const extracted=execFileSync('pdftotext',['-enc','UTF-8',out+'/'+lang+'.pdf','-'],{encoding:'utf8'}),logical=await drawnLogicalText(pdf);ok(logical.text===title+text,lang+' PDF entire logical title and body');ok(logical.text.endsWith(text),lang+' PDF exact tail retained');ok(glyphInventory(extracted)===glyphInventory(logical.text),lang+' independent Poppler complete character inventory');
 const errors=execFileSync('python',['-c','import fitz,sys,json; d=fitz.open(sys.argv[1]); print(json.dumps({"pages":len(d),"warnings":fitz.TOOLS.mupdf_warnings()}))',out+'/'+lang+'.pdf'],{encoding:'utf8'});const info=JSON.parse(errors);ok(!info.warnings,lang+' reader warnings');
 const docx=await renderWorkspaceFile(s,'docx'),xml=strFromU8(unzipSync(docx)['word/document.xml']);ok(JSON.stringify(docxParagraphs(docx))===JSON.stringify([title,text]),lang+' independent DOCX full paragraphs');if(lang==='ar')ok(xml.includes('w:bidi')&&xml.includes('w:rtl'),'Arabic DOCX direction');
 const txt=await renderWorkspaceFile(s,'txt');ok(new TextDecoder().decode(txt)===text,lang+' exact text export');
 execFileSync('pdftoppm',['-f','1','-singlefile','-scale-to','1100','-png',out+'/'+lang+'.pdf',out+'/'+lang],{stdio:'pipe'});
 result.push({lang,bytes:pdf.length,fonts:loads.length,extractedCharacters:extracted.length,pages:info.pages});
}
const snapshots=[];
const mixture='中文と日本語 العربية हिन्दी ไทย မြန်မာ नेपाली 한국어 English 123.45 https://example.com/a?x=123';
const paragraphs=Array.from({length:55},(_,i)=>`P${String(i).padStart(3,'0')}: ${mixture} END_P${String(i).padStart(3,'0')}.`);
snapshots.push({id:'long-mixed',title:'Long mixed document',text:paragraphs.join('\n')+'\nFINAL_MIXED_中文العربيةहिन्दी_123_END',expected:[...paragraphs,'FINAL_MIXED_中文العربيةहिन्दी_123_END'],minPages:3});
const huge=Array.from({length:42},(_,i)=>`CELL${String(i).padStart(3,'0')}: ${mixture} STOP${String(i).padStart(3,'0')};`).join(' '),other='RIGHT_CELL_0',rows=Array.from({length:40},(_,i)=>[`ROW_${String(i).padStart(3,'0')}_中文العربية_END`,`VALUE_${String(i).padStart(3,'0')}_हिन्दीไทย_END`]);
snapshots.push({id:'table-across-pages',title:'Table across pages',text:['INTRO_TABLE_START','| CELL_A | CELL_B |','| --- | --- |',`| ${huge} | ${other} |`,...rows.map(row=>'| '+row.join(' | ')+' |'),'FINAL_TABLE_中文العربيةहिन्दी_987_END'].join('\n'),expected:['INTRO_TABLE_START','CELL_A','CELL_B',huge,other,...rows.flat(),'FINAL_TABLE_中文العربيةहिन्दी_987_END'],minPages:3,table:true,other,huge,rows});
const stress=[];
for(const c of snapshots){
 const s={title:c.title,text:c.text,revisionId:'development-'+c.id,revisionNumber:7,contentHash:createHash('sha256').update(c.text).digest('hex')};
 ok(c.text.length<=12000,c.id+' within supported draft length');loads=[];const pdf=await renderWorkspaceFile(s,'pdf'),file=out+'/'+c.id+'.pdf';writeFileSync(file,pdf);const logical=await drawnLogicalText(pdf);
 ok(logical.pages.length>=c.minPages,c.id+' actually spans multiple pages');
 if(c.table){
  const repeated=logical.pages.map(lines=>lines.join('')).filter(text=>text.includes('CELL_ACELL_B')).length;ok(repeated>=2,'table headers repeat on later pages');
  // A long first cell continues on the next page, so its short neighbour is drawn between its portions.
  // Remove only the explicitly known repeated header and that one neighbour before exact comparison.
  const flat=logical.text.replaceAll('CELL_ACELL_B','').replace(c.other,'');
  ok(flat===c.title+c.expected.filter(x=>!['CELL_A','CELL_B',c.other].includes(x)).join(''),'cross-page table retains every cell character in order');
  ok(logical.pages.filter(lines=>lines.some(t=>/CELL\d{3}/.test(t))).length>=2,'one long table row is actually split across pages');
 }else ok(logical.text===c.title+c.expected.join(''),'long mixed document retains all original paragraphs');
 const extracted=execFileSync('pdftotext',['-enc','UTF-8',file,'-'],{encoding:'utf8'});ok(glyphInventory(extracted)===glyphInventory(logical.text),c.id+' independent full PDF character inventory');ok(logical.text.endsWith(c.expected.at(-1)),c.id+' exact mixed-script final marker');
 const docx=await renderWorkspaceFile(s,'docx');ok(JSON.stringify(docxParagraphs(docx))===JSON.stringify([c.title,...c.expected]),c.id+' independent full DOCX paragraph/cell sequence');
 const txt=await renderWorkspaceFile(s,'txt');ok(new TextDecoder().decode(txt)===c.text,c.id+' original text export');
 const errors=JSON.parse(execFileSync('python',['-c','import fitz,sys,json; d=fitz.open(sys.argv[1]); print(json.dumps({"pages":len(d),"warnings":fitz.TOOLS.mupdf_warnings()}))',file],{encoding:'utf8'}));ok(!errors.warnings,c.id+' independent reader warnings');
 for(const n of [1,Math.ceil(logical.pages.length/2),logical.pages.length])execFileSync('pdftoppm',['-f',String(n),'-l',String(n),'-singlefile','-scale-to','1100','-png',file,out+'/'+c.id+'-page-'+n],{stdio:'pipe'});
 stress.push({id:c.id,characters:c.text.length,pages:logical.pages.length,bytes:pdf.length,logicalText:'full_exact',independentCharacterInventory:'full_exact',docxParagraphs:'full_exact',nativeSpeakerReview:'not_run'});
}
const report={passed:true,checks,cases:result,stress,limitations:{arabicExtraction:'standard reader visual order and directional controls differ; logical order and complete character inventory verified separately',nativeSpeakerReview:'not_run',physicalScreenReader:'not_run',externalOfficeVisualReview:'not_run'},realProviderCalls:0,productionWrites:0};
writeFileSync(out+'/checks.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
