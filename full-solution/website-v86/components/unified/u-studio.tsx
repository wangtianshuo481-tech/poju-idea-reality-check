'use client';
// 方法工作室 pages (2026-11-12): #/studio (my methods; a new draft from blank, from the platform sample, or by importing a
// ZIP / guidance.json) and #/studio/<skillId> (the editor). The editor is not a prompt box: left, the parts of the method
// and its steps; centre, the selected part (instruction, why, inputs, artifact fields, completion rule, transitions,
// failure help, hints, example …) with where each came from (作者材料 / AI 推导 / 作者已确认); right, the sandbox tests
// with input, execution trace, output and verdict. Below the parts: AI drafting from the author's materials, the author's
// confirmation, the publishing gate with every unmet condition, publishing, and the versions (withdraw, disable, export).
// Interface text goes through t(); text the server wrote (gate messages, trace details, warnings) through tx(). The
// author's own method text is shown as written.
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {t,tx,fmtDate,currentLang} from '../poju/poju-i18n';
import {u,useU,newKey,uploadFile,useSpace,ownMaterials,type UError,type UploadState} from './u-api';
import {useProduct,useUnifiedWorkspace} from '../products/product-context';
import {DemoBanner,ErrorBox,Loading,Empty,Badge,When,Section} from './u-kit';
import {UrlImport,MaterialOrigin,extractUpload,UPLOAD_ACCEPT} from './u-shell';
import {MEDIA_ACCEPT,withMedia} from './u-media';
import {quoteSpan} from '../../lib/unified/media-text';
import {quoteLink} from '../../lib/unified/route-view';
import {MaterialShelf} from './u-material-shelf';
import {ENTRY_KINDS,ENTRY_LABEL,PERSONAS,PERSONA_LABEL} from '../../lib/unified/skill-schema';
import {StageBar,StudentView,HandIns} from './u-studio-guide';
import {registerNavigationGuard} from './u-navigation-guard';
import {SkillQuality} from './u-skill-quality';
import './u-studio.css';

type Go=(hash:string)=>void;
type Draft=any;type Prov='author_material'|'ai_derived'|'author_confirmed';

// ——— labels ——————————————————————————————————————————————————————————
export const PROV_LABEL=():Record<string,string>=>({author_material:t('作者材料'),ai_derived:t('AI 推导'),author_confirmed:t('作者已确认')});
export const CATEGORY=():Record<string,string>=>({typical:t('典型用户'),weak_or_missing:t('基础不足或材料缺失'),boundary_or_misuse:t('边界或误用')});
export const STATE_LABEL=():Record<string,string>=>({draft:t('草稿'),published:t('已发布'),withdrawn:t('已撤回'),disabled:t('已安全停用')});
export const VIS_LABEL=():Record<string,string>=>({private:t('私有'),group:t('指定群体'),public_requested:t('申请公开（未开放）')});
const FIELD=():Record<string,string>=>({title:t('标题'),description:t('说明'),intended_users:t('适用人群'),goals:t('目标'),out_of_scope:t('不做的事'),prerequisites:t('先备条件'),
 input_schema:t('需要的输入'),license:t('许可声明'),materials:t('资料与权利'),permissions:t('权限声明'),rubric:t('评分量规'),escalation:t('停止并转给真人的条件'),tests:t('测试用例'),
 author:t('作者'),skill_id:'skill_id',steps:t('步骤'),version:t('版本'),changelog:t('变更说明'),is_demo:t('示例标记'),visibility:t('可见范围'),
 teaching:t('教学设计'),entries:t('学习者从哪里开始'),id:t('编号'),instruction:t('指令'),why:t('为什么'),required_inputs:t('需要的输入'),expected_artifact:t('交付'),completion_rule:t('完成规则'),transitions:t('去向'),failure_help:t('卡住时的帮助'),
 hints:t('提示'),example:t('示例'),reference_csv:t('原表（CSV，第一行是列名）'),key_columns:t('组合键的列（用逗号分开）'),amount_column:t('金额列'),expected_difference:t('确认的重复金额'),criterion:t('评分标准'),levels:t('等级'),expected:t('预期'),input:t('输入'),display_name:t('作者名称'),fields:t('字段'),message:t('说明'),rubric_ids:t('评分项')});
const TRACE_AT=():Record<string,string>=>({validate_input:t('检查输入'),scan_input:t('扫描指令性文字'),permissions:t('权限'),scope:t('范围'),enter_step:t('进入步骤'),check_step:t('检查作品')});
const RULE_TYPE=():Record<string,string>=>({required_fields:t('必填字段齐全'),number_range:t('数值在范围内'),rubric:t('按评分量规评价'),human_review:t('由人确认'),table_reconcile:t('表格核对（程序检查）'),table_format:t('表格格式（程序逐格检查）')});
const COND=():Record<string,string>=>({valid:t('通过'),invalid:t('没通过'),approved:t('确认通过'),rejected:t('退回'),always:t('总是')});
const TOOL_LABEL=():Record<string,string>=>({form:t('表单（form）'),artifact_check:t('产物检查（artifact_check）'),retrieval_project_materials:t('读取项目资料（retrieval_project_materials）')});
const short=(h:string|null|undefined)=>h?h.slice(0,10):'—';
/** List separator of the page language. */
export const sep=()=>currentLang()==='en'?', ':'、';
/** Where a schema problem is, in words: "第 2 步 · 指令". */
export function fieldPath(path:(string|number)[]){
 const F=FIELD();const out:string[]=[];
 for(let i=0;i<path.length;i++){const p=path[i];
  if(typeof p==='number'){const parent=path[i-1];out.push(parent==='steps'?t('第 {n} 步',{n:p+1}):parent==='tests'?t('测试 {n}',{n:p+1}):parent==='rubric'?t('评分项 {n}',{n:p+1}):t('第 {n} 项',{n:p+1}));}
  else out.push(F[p]??p);}
 return out.join(' · ');
}
export function problemText(p:{path:(string|number)[];kind:string;n?:number}){
 const field=fieldPath(p.path);
 return p.kind==='empty'?t('{field}：还没有填写',{field}):p.kind==='too_few'?t('{field}：至少需要 {n} 项',{field,n:p.n??1}):p.kind==='too_many'?t('{field}：最多 {n} 项',{field,n:p.n??0}):p.kind==='format'?t('{field}：格式不对',{field}):t('{field}：内容不符合要求',{field});
}
function outputText(o:any){
 if(!o)return '—';
 if(o.outcome==='requires_input')return t('要求补充：{fields}',{fields:(o.missing??[]).join(', ')});
 if(o.outcome==='enter_step')return t('进入步骤「{step}」',{step:o.step});
 if(o.outcome==='refuse_out_of_scope')return t('按范围拒绝：{item}',{item:o.item});
 if(o.outcome==='step_feedback')return o.result==='pass'?t('学员会看到：通过'):o.result==='needs_review'?t('学员会看到：等复核'):t('学员会看到：需要修改（{n} 处）',{n:(o.findings??[]).length});
 return JSON.stringify(o);
}

// ——— small pieces ——————————————————————————————————————————————————————
/** One action at a time: no double submit; the error stays next to the button. */
function useAct(){
 const [busy,setBusy]=useState<string|null>(null),[error,setError]=useState<UError|null>(null);
 const run=useCallback(async(name:string,fn:()=>Promise<unknown>)=>{if(busy)return;setBusy(name);setError(null);try{await fn();}catch(e){setError(e as UError);}finally{setBusy(null);}},[busy]);
 return{busy,error,setError,run};
}
export function ProvBadge({p}:{p:Prov|undefined}){
 if(!p)return <span className="us-prov us-prov-none">{t('未填写')}</span>;
 return <span className={'us-prov us-prov-'+p}>{PROV_LABEL()[p]}</span>;
}
function Field({label,children,hint,id}:{label:string;children:ReactNode;hint?:string;id?:string}){
 return <div className="us-field"><label htmlFor={id}>{label}</label>{children}{hint?<small className="pj-muted">{hint}</small>:null}</div>;
}
function ListEdit({label,items,onChange,max,placeholder,id}:{label:string;items:string[];onChange:(v:string[])=>void;max:number;placeholder?:string;id:string}){
 return <fieldset className="us-list"><legend>{label}</legend>
  {items.map((x,i)=><div className="us-list-row" key={i}>
   <input id={i===0?id:undefined} aria-label={label+' '+(i+1)} value={x} onChange={e=>onChange(items.map((y,j)=>j===i?e.target.value:y))} placeholder={placeholder}/>
   <button type="button" className="pj-btn quiet" aria-label={t('删除第 {n} 项',{n:i+1})} onClick={()=>onChange(items.filter((_,j)=>j!==i))}>×</button></div>)}
  {items.length<max?<button type="button" className="pj-link" onClick={()=>onChange([...items,''])}>{t('添加一项')}</button>:<small className="pj-muted">{t('最多 {n} 项',{n:max})}</small>}
 </fieldset>;
}
function Checks({items,onChange,options,label}:{items:string[];onChange:(v:string[])=>void;options:{value:string;label:string}[];label:string}){
 return <fieldset className="us-checks"><legend>{label}</legend>{options.length?options.map(o=><label key={o.value} className="us-check"><input type="checkbox" checked={items.includes(o.value)} onChange={e=>onChange(e.target.checked?[...items,o.value]:items.filter(x=>x!==o.value))}/>{o.label}</label>):<small className="pj-muted">{t('还没有可选的项。')}</small>}</fieldset>;
}
function Head({title,prov,onConfirm,busy}:{title:string;prov?:Prov;onConfirm?:()=>void;busy?:boolean}){
 return <div className="us-head"><h3>{title}</h3><ProvBadge p={prov}/>{prov&&prov!=='author_confirmed'&&onConfirm?<button type="button" className="pj-btn" disabled={busy} onClick={onConfirm}>{t('我看过了，确认这一项')}</button>:null}</div>;
}
async function downloadExport(versionId:string,name:string,space:'real'|'demo'){
 const r=await fetch(`/api/v2/skill-versions/${versionId}/export`,{credentials:'same-origin',headers:{'x-poju-lang':currentLang(),...(space==='demo'?{'x-poju-space':'demo'}:{})}});
 if(!r.ok||(r.headers.get('content-type')??'').includes('json')){let env:any=null;try{env=await r.json();}catch{}throw Object.assign(new Error(env?.error?.message??t('导出没有成功。')),{code:env?.error?.code??'UNKNOWN',next:env?.error?.next??'',status:r.status}) as UError;}
 const blob=await r.blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

// ——— #/studio ————————————————————————————————————————————————————————
export function StudioHome({go}:{go:Go}){
 const list=useU<{skills:any[];demo:boolean}>('/skills');const health=useU<any>('/health');const space=useSpace();
 const [title,setTitle]=useState('');const act=useAct();const [preview,setPreview]=useState<{skillId:string;preview:any}|null>(null);
 const keyRef=useRef<string|null>(null);const fileRef=useRef<HTMLInputElement>(null);
 const create=(from:'blank'|'sample')=>act.run(from,async()=>{keyRef.current??=newKey();const r=await u<{skillId:string}>('POST','/skills/drafts',{title:title.trim(),from},{idem:keyRef.current});keyRef.current=null;go('#/studio/'+r.skillId);});
 const importFile=(f:File|undefined)=>{if(!f)return;act.run('import',async()=>{
  if(f.size>2_000_000)throw Object.assign(new Error(t('文件超过 2 MB 上限。')),{code:'INVALID_FILE',next:'',status:400}) as UError;
  let r:{skillId:string;preview:any};
  if(/\.json$/i.test(f.name)){let g:unknown;try{g=JSON.parse(await f.text());}catch{throw Object.assign(new Error(t('这个文件不是有效的 JSON。')),{code:'INVALID_FILE',next:'',status:400}) as UError;}
   const made=await u<{skillId:string;preview?:any}>('POST','/skills/drafts',{title:title.trim(),from:'import',guidance:g},{idem:newKey()});r={skillId:made.skillId,preview:made.preview??null};}
  else r=await u('POST','/skills/import',undefined,{raw:new Uint8Array(await f.arrayBuffer()),idem:newKey()});
  setPreview(r);list.reload();
 });if(fileRef.current)fileRef.current.value='';};
 const ai=health.data?.model;
 return <div className="pj-page us-page">
  <DemoBanner/>
  <header className="us-top"><h1>{t('方法工作室')}</h1>
   <p className="pj-muted">{t('把你的经验做成可以测试、可以按版本安装的分步指导方法：步骤、判断点、错误处理、示例、评价标准和停止条件。AI 可以按你的资料起草，但起草不等于你的认可；发布前要通过三类沙盒测试，并由你确认关键规则和材料权利。')}</p>
   <p className="us-ai-line">{ai?ai.configured?t('AI 起草：已连接（{model}）',{model:ai.model??''}):<>{t('AI 尚未连接')}{' · '}{t('你仍然可以手动编写方法。')}</>:null}</p>
  </header>
  <Section title={t('新的方法')}>
   <div className="us-new">
    <Field label={t('标题')} id="us-new-title"><input id="us-new-title" value={title} maxLength={160} onChange={e=>setTitle(e.target.value)} placeholder={t('例如：研究提案修改四步')}/></Field>
    <div className="u-actions">
     <button type="button" className="pj-btn primary" disabled={!!act.busy||!title.trim()} onClick={()=>create('blank')}>{act.busy==='blank'?t('正在建立…'):t('从空白开始')}</button>
     <button type="button" className="pj-btn" disabled={!!act.busy} onClick={()=>create('sample')}>{act.busy==='sample'?t('正在建立…'):t('从平台示例开始')}</button>
     <label className="pj-btn us-file">{act.busy==='import'?t('正在导入…'):t('导入 ZIP 或 guidance.json')}<input ref={fileRef} type="file" accept=".zip,.json,application/zip,application/json" disabled={!!act.busy} onChange={e=>importFile(e.target.files?.[0])}/></label>
    </div>
    <p className="pj-muted us-small">{t('从示例开始得到的是平台的结构示例（标着“示例”），不是真实课程；改成你自己的内容并取消示例标记后，才能在真实空间发布。导入的包只会成为草稿：不授予任何工具，不运行任何脚本，里面的指令只当作文字。')}</p>
    <ErrorBox error={act.error}/>
   </div>
   {preview?<ImportPreview data={preview.preview} onOpen={()=>go('#/studio/'+preview.skillId)} onClose={()=>setPreview(null)}/>:null}
  </Section>
  <Section title={t('用现成的技能改')}>
   <GithubImport onDone={r=>{setPreview(r);list.reload();}}/>
  </Section>
  <Section title={t('我的方法')} aside={list.loading?<span className="pj-muted">{t('正在载入…')}</span>:null}>
   <ErrorBox error={list.error} onRetry={list.reload}/>
   {!list.data&&!list.error?<Loading/>:null}
   {list.data&&!list.data.skills.length?<Empty title={t('还没有方法')}>{t('写一个标题从空白开始，或者从平台示例开始看看一份完整的方法长什么样。')}</Empty>:null}
   <ul className="us-cards">{list.data?.skills.map(s=><li key={s.id} className="us-card">
    <div className="us-card-h"><a href={'#/studio/'+s.id} onClick={e=>{e.preventDefault();go('#/studio/'+s.id);}}>{s.title||t('（未命名）')}</a>
     <Badge state={s.state} label={STATE_LABEL()[s.state]??s.state}/>{s.isDemoContent?<Badge state="paused" label={t('示例内容')}/>:null}</div>
    <p className="pj-muted us-small">{s.latestVersion?t('最新版本 {version}（{state}）',{version:s.latestVersion.version,state:STATE_LABEL()[s.latestVersion.state]??s.latestVersion.state}):t('还没有发布')}{' · '}{t('更新于')} <When at={s.updatedAt}/></p>
    <p className="us-small">{s.schemaProblems?t('还有 {n} 处要填写或修正',{n:s.schemaProblems}):t('格式完整')}{s.aiPending?' · '+t('{n} 处 AI 推导待确认',{n:s.aiPending}):''}{s.aiDraft==='queued'?' · '+t('AI 起草排队中'):''}</p>
   </li>)}</ul>
  </Section>
  {space==='demo'?<p className="pj-muted us-small">{t('示例空间里的方法都标着示例，不会进入你的真实空间。')}</p>:null}
 </div>;
}
/** Reuse a skill someone already published (GitHub, Agent Skills layout). A link to a repository with several skills
 *  lists them to choose from. The draft keeps the source, the commit and the license. */
export function GithubImport({onDone}:{onDone:(r:{skillId:string;preview:any})=>void}){
 const act=useAct();const [url,setUrl]=useState('');const [choices,setChoices]=useState<{repo:string;commit:string;choices:{path:string;name:string}[]}|null>(null);
 const keys=useRef(new Map<string,string>()),inflight=useRef(false);
 const run=(link:string)=>{if(inflight.current)return;inflight.current=true;const target=link.trim();const key=keys.current.get(target)??newKey();keys.current.set(target,key);
  void act.run('gh',async()=>{const r=await u<any>('POST','/skills/import-github',{url:target},{idem:key});
   if(r.choices){setChoices(r);return;}keys.current.delete(target);setChoices(null);setUrl('');onDone({skillId:r.skillId,preview:r.preview});}).finally(()=>{inflight.current=false;});};
 return <div>
  <p className="pj-muted us-small">{t('GitHub、ClawHub、skills.sh 上已经有很多同样格式（SKILL.md）的技能，包括辅导类技能。填它在 GitHub 上的链接，就能导入成你的草稿再改。只读公开仓库；脚本不导入也不运行；会记下来源、提交和许可证。')}</p>
  <form className="u-upload u-url" onSubmit={e=>{e.preventDefault();if(url.trim())run(url);}}>
   <label className="u-grow">{t('技能的 GitHub 链接')}<input type="url" inputMode="url" value={url} maxLength={1000} placeholder="https://github.com/owner/repo/tree/main/skills/name" onChange={e=>setUrl(e.target.value)}/></label>
   <button className="pj-btn" disabled={!url.trim()||!!act.busy}>{act.busy==='gh'?t('正在读取…'):t('从 GitHub 导入')}</button>
  </form>
  <ErrorBox error={act.error}/>
  {choices?<div className="us-panel"><p>{t('{repo} 里有 {n} 个技能，选一个导入：',{repo:choices.repo,n:choices.choices.length})}</p>
   <ul className="u-choices">{choices.choices.map(ch=><li key={ch.path}><button type="button" className="pj-btn quiet" disabled={!!act.busy} onClick={()=>run(`https://github.com/${choices.repo}/tree/${choices.commit}/${ch.path}`)}><b>{ch.name}</b> <span className="pj-muted us-small">{ch.path}</span></button></li>)}</ul></div>:null}
  <p className="pj-muted us-small">{t('许可证允许再分发（例如 MIT、Apache-2.0、CC-BY）的技能，改完可以照常发布，导出时会附上来源和原许可证；没有写许可证的，只能自己用，发布给别人前要有原作者授权。')}</p>
 </div>;
}
const ROLE=():Record<string,string>=>({guidance:'guidance.json',skill_md:'SKILL.md',reference:t('参考资料'),tests:t('测试'),report:t('兼容性报告'),ignored:t('未使用')});
export function ImportPreview({data,onOpen,onClose}:{data:any;onOpen:()=>void;onClose:()=>void}){
 if(!data)return <div className="us-panel" role="status"><p>{t('已建立草稿。')}</p><div className="u-actions"><button type="button" className="pj-btn primary" onClick={onOpen}>{t('打开草稿')}</button></div></div>;
 return <div className="us-panel" role="status" aria-live="polite">
  <h3>{t('导入结果：权限预览')}</h3>
  <dl className="u-kv">
   <dt>{t('声明的工具')}</dt><dd>{data.declaredTools.length?data.declaredTools.join(', '):t('无')}</dd>
   <dt>{t('平台没有的工具')}</dt><dd>{data.unknownTools.length?<b className="us-bad">{data.unknownTools.join(', ')}</b>:t('无')}</dd>
   <dt>{t('网络访问')}</dt><dd>{data.network?<b className="us-bad">{t('声明需要')}</b>:t('不需要')}</dd>
   <dt>{t('SKILL.md 里写的工具')}</dt><dd>{data.frontmatterTools.length?data.frontmatterTools.join(', '):t('无')}</dd>
   <dt>{t('现在授予的工具')}</dt><dd><b>{t('无（导入不授予任何工具）')}</b></dd>
   <dt>{t('像指令的文字')}</dt><dd>{t('{n} 处，只当作数据',{n:data.instructionSignals})}</dd>
  </dl>
  {/* 2026-11-16: a Methodlet / 教作 teaching package — what was read from lesson.json, and the manifest checked file by file */}
  {data.lesson?<p className="us-small">{t('教学包 {format} · 版本 {label} · {steps} 步（最后一步是独立新任务）· {rubric} 条完成标准 · {materials} 份来源（可随课分享 {shareable}，只登记链接 {linkOnly}）',{format:data.lesson.format,label:data.lesson.versionLabel??'—',steps:data.lesson.steps,rubric:data.lesson.rubric,materials:data.lesson.materials,shareable:data.lesson.shareable,linkOnly:data.lesson.linkOnly})}</p>:null}
  {data.manifest?<p className={'us-small'+(data.manifest.mismatched.length||data.manifest.missing.length?' us-bad':'')}>{t('文件清单 {format}：列出 {listed} 个，核对一致 {verified} 个，不一致 {bad} 个，缺少 {missing} 个，未列出 {unlisted} 个',{format:data.manifest.format??'—',listed:data.manifest.listed,verified:data.manifest.verified,bad:data.manifest.mismatched.length,missing:data.manifest.missing.length,unlisted:data.manifest.unlisted.length})}</p>:null}
  {data.warnings.length?<><h4>{t('注意事项')}</h4><ul className="us-warn">{data.warnings.map((w:string,i:number)=><li key={i}>{tx(w)}</li>)}</ul></>:null}
  {data.skipped?.length?<details><summary>{t('没有导入的文件（{n} 个）',{n:data.skipped.length})}</summary><ul className="us-small">{data.skipped.map((p:string)=><li key={p}><code>{p}</code></li>)}</ul></details>:null}
  <details><summary>{t('包里的文件（{n} 个）',{n:data.files.length})}</summary><ul className="us-small">{data.files.map((f:any)=><li key={f.path}><code>{f.path}</code> · {ROLE()[f.role]??f.role} · {t('{n} 字',{n:f.chars})}{f.signals?' · '+t('{n} 处像指令的文字',{n:f.signals}):''}</li>)}</ul></details>
  <div className="u-actions"><button type="button" className="pj-btn primary" onClick={onOpen}>{t('打开草稿')}</button><button type="button" className="pj-btn quiet" onClick={onClose}>{t('关闭')}</button></div>
 </div>;
}

// ——— #/studio/<id> ————————————————————————————————————————————————————
type Part='quality'|'overview'|'inputs'|'entries'|'rubric'|'escalation'|'tests'|'materials'|'permissions'|'ai'|'publish'|'student'|'handins'|`step:${string}`;
export function StudioSkill({id,go,initialPart}:{id:string;go:Go;initialPart?:'student'|'overview'|'ai'|'quality'|'publish'}){
 const view=useU<any>('/skills/'+id,[id]);const space=useSpace();
 // 教学制作台 (2026-11-13): a teacher starts from the materials, so a skill without materials opens on 导入资料并起草
 const teach=useProduct()==='teach';const firstPart=(sk:any):Part=>initialPart??(teach&&!(sk?.materialIds?.length)?'ai':'overview');
 const [editing,setEditing]=useState<{id:string;version:number;saved:Draft;draft:Draft}|null>(null);
 const draft=editing?.draft??null;
 const setDraft=(draft:Draft)=>setEditing(e=>e?{...e,draft}:e);
 const [part,setPart]=useState<Part>(()=>firstPart(view.data?.skill));const act=useAct();
 const base=view.data?.skill;const reloadView=view.reload;
 const unified=useUnifiedWorkspace();const deleted=useRef(false);
 // Compare local edits to the revision they began on. A refresh can bring a new server draft;
 // comparing to that new draft would mistake the old, untouched editor for a local edit.
 const dirty=!!editing&&JSON.stringify(editing.draft)!==JSON.stringify(editing.saved);
 const adopt=(saved:any)=>setEditing({id:saved.id,version:saved.version,saved:saved.draft,draft:saved.draft});
 useEffect(()=>{if(!base)return;if(editing?.id!==base.id){adopt(base);setPart(firstPart(base));}else if(!dirty)adopt(base);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[base?.id,base?.version]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 useEffect(()=>{if(unified&&dirty)return registerNavigationGuard(()=>deleted.current||confirm(t('有没保存的修改。确定离开吗？')));},[unified,dirty]);
 // AI drafting runs as a background job: look again every few seconds while it is queued (stops when it ends)
 useEffect(()=>{if(base?.aiDraftState?.state!=='queued')return;const tm=setInterval(()=>{if(!dirty)void reloadView();},4000);return()=>clearInterval(tm);},[base?.aiDraftState?.state,dirty,reloadView]);
 if(view.error&&!view.data)return <div className="pj-page us-page"><DemoBanner/><p><a href="#/studio" onClick={e=>{e.preventDefault();go('#/studio');}}>{teach?t('← 我的教学技能'):t('← 方法工作室')}</a></p><ErrorBox error={view.error} onRetry={view.reload}/></div>;
 if(!view.data||!editing||!draft||editing.id!==base?.id)return <div className="pj-page us-page"><DemoBanner/><Loading/></div>;
 const v=view.data;const prov:Record<string,Prov>=base.provenance;
 const changed=()=>{const out:Record<string,unknown>={};for(const k of Object.keys(draft))if(JSON.stringify(draft[k])!==JSON.stringify(editing.saved[k]))out[k]=draft[k];return out;};
 // 2026-11-16: a source the author added from one of their own materials brings that material into the method's list
 const save=(confirm:string[]=[],extra:Record<string,unknown>={})=>act.run('save',async()=>{const d=changed();const have:string[]=view.data?.skill?.materialIds??[];
  const cited=[...new Set(((draft as any).steps??[]).flatMap((s:any)=>(s.sources??[]).map((x:any)=>x.material)))].filter((m:any)=>typeof m==='string'&&!have.includes(m)) as string[];
  const next=await u('PATCH',`/skills/${id}/draft`,{version:editing.version,...(Object.keys(d).length?{draft:d}:{}),...(confirm.length?{confirm}:{}),...(cited.length?{materialIds:[...have,...cited].slice(0,10)}:{}),...extra},{ifMatch:editing.version});view.setData(next);adopt(next.skill);});
 const set=(k:string,val:unknown)=>setDraft({...draft,[k]:val});
 const steps:any[]=draft.steps;
 const setStep=(i:number,st:any)=>set('steps',steps.map((x,j)=>j===i?st:x));
 const confirmBtn=(key:string)=>()=>save([key]);
 const nav:{part:Part;label:string;prov?:Prov;flag?:boolean}[]=[
  ...(teach?[{part:'ai' as Part,label:t('导入资料并起草')}]:[]),
  {part:'overview',label:t('概要'),prov:prov.title},{part:'inputs',label:t('需要的输入'),prov:prov.input_schema},
  ...steps.map((st,i)=>({part:`step:${st.id}` as Part,label:t('第 {n} 步',{n:i+1})+' · '+(st.id||'—'),prov:prov['step:'+st.id]})),
  {part:'quality',label:t('指导设计与检查'),prov:prov.teaching},{part:'entries',label:t('学习者从哪里开始')},{part:'rubric',label:t('评分量规'),prov:prov.rubric},{part:'escalation',label:t('停止与转人工'),prov:prov.escalation},{part:'tests',label:t('测试用例'),prov:prov.tests},
  // 续五: what a student sees, before publishing
  {part:'student',label:t('学生看到的样子')},
  {part:'materials',label:t('资料与权利'),prov:prov.materials},{part:'permissions',label:t('权限声明'),prov:prov.permissions},
  ...(teach?[]:[{part:'ai' as Part,label:t('AI 起草')}]),{part:'publish',label:teach?t('发布给学生'):t('确认与发布'),flag:!v.gate.ok},
  // 续五: the versions learners chose to send back
  ...(base.latestVersionId?[{part:'handins' as Part,label:t('学员交来的作品')}]:[]),
 ];
 const navIdx=nav.findIndex(n=>n.part===part);
 const stepIndex=part.startsWith('step:')?steps.findIndex(s=>'step:'+s.id===part):-1;
 const addStep=()=>{let n=steps.length+1;while(steps.some(s=>s.id==='step-'+n))n++;const sid='step-'+n;
  const prevLast=steps.length?{...steps[steps.length-1],transitions:steps[steps.length-1].transitions.map((x:any)=>x.next==='END'?{...x,next:sid}:x)}:null;
  set('steps',[...(prevLast?[...steps.slice(0,-1),prevLast]:[]),{id:sid,instruction:'',why:'',required_inputs:[],expected_artifact:{type:'text',fields:['result']},completion_rule:{type:'required_fields',fields:['result']},transitions:[{condition:'valid',next:'END'},{condition:'invalid',next:sid}],failure_help:''}]);setPart(`step:${sid}`);};
 return <div className="pj-page us-page">
  <DemoBanner/>
  <p className="us-crumb"><a href="#/studio" onClick={e=>{e.preventDefault();if(unified||!dirty||confirm(t('有没保存的修改。确定离开吗？')))go('#/studio');}}>{teach?t('← 我的教学技能'):t('← 方法工作室')}</a></p>
  <header className="us-top us-top-skill">
   <h1>{draft.title||t('（未命名）')}</h1>
   <div className="us-meta"><Badge state={base.state} label={STATE_LABEL()[base.state]??base.state}/>{base.isDemoContent?<Badge state="paused" label={t('示例内容')}/>:null}
    <span className="pj-muted us-small">{t('内容指纹 {hash}',{hash:short(base.draftHash)})}</span>{base.origin==='import'?<span className="pj-muted us-small">{t('来自导入的包')}</span>:base.origin==='sample'?<span className="pj-muted us-small">{t('来自平台示例')}</span>:null}</div>
   <div className="us-savebar" role="status" aria-live="polite">
    {dirty?<span className="us-unsaved">{t('有没保存的修改')}</span>:<span className="pj-muted">{t('已保存')}</span>}
    <button type="button" className="pj-btn primary" disabled={!dirty||!!act.busy} onClick={()=>save()}>{act.busy==='save'?t('正在保存…'):t('保存')}</button>
    <button type="button" className="pj-btn" disabled={dirty||!!act.busy} onClick={()=>go('#/studio/'+id+'/teaching-plan')}>{t('从资料编排教学流程')}</button>
    {dirty?<button type="button" className="pj-btn quiet" disabled={!!act.busy} onClick={()=>adopt(base)}>{t('放弃修改')}</button>:null}
    {/* 2026-11-12: a draft that was never published can be deleted here (published methods are withdrawn or disabled instead) */}
    {!base.latestVersionId?<button type="button" className="pj-btn quiet us-danger" disabled={!!act.busy} onClick={()=>{if(!confirm(t('删除草稿「{title}」？它会从“我的方法”里消失；资料库里的资料不受影响。',{title:draft.title||t('（未命名）')})))return;act.run('delete',async()=>{await u('DELETE',`/skills/${id}`);deleted.current=true;go('#/studio');});}}>{act.busy==='delete'?t('正在删除…'):t('删除草稿')}</button>:null}
   </div>
   <ErrorBox error={act.error} onRetry={act.error&&['VERSION_CONFLICT','PRECONDITION_FAILED'].includes((act.error as UError).code)?()=>{act.setError(null);view.reload();}:undefined}/>
  </header>
  <StageBar skill={base} view={v} draft={draft} part={part} setPart={p=>setPart(p as Part)} teach={teach}/>
  <div className="us-editor">
   <nav className="us-nav" aria-label={t('方法的各个部分')}>
    <ul>{nav.map(n=><li key={n.part}><button type="button" aria-current={part===n.part?'true':undefined} onClick={()=>setPart(n.part)}><span>{n.label}</span>{n.prov?<span className={'us-dot us-dot-'+n.prov} title={PROV_LABEL()[n.prov]} aria-label={PROV_LABEL()[n.prov]}/>:null}{n.flag?<span className="us-flag" aria-label={t('还有条件没有满足')}>!</span>:null}</button></li>)}</ul>
    <button type="button" className="pj-link" onClick={addStep} disabled={steps.length>=20}>{t('添加一步')}</button>
    <p className="us-legend us-small"><span className="us-dot us-dot-author_material"/>{t('作者材料')} <span className="us-dot us-dot-ai_derived"/>{t('AI 推导')} <span className="us-dot us-dot-author_confirmed"/>{t('作者已确认')}</p>
   </nav>
   <main className="us-centre">
    {part==='quality'?<SkillQuality id={id} draft={draft} set={set} view={v} dirty={dirty} go={part=>setPart(part as Part)} confirm={()=>save(['teaching','entries'])} busy={!!act.busy}/>:null}
    {part==='overview'?<Overview draft={draft} set={set} prov={prov} confirm={confirmBtn} busy={!!act.busy} published={!!base.latestVersionId}/>:null}
    {part==='inputs'?<Inputs draft={draft} set={set} prov={prov.input_schema} onConfirm={confirmBtn('input_schema')} busy={!!act.busy}/>:null}
    {stepIndex>=0?<StepEditor key={steps[stepIndex].id} i={stepIndex} step={steps[stepIndex]} draft={draft} onChange={st=>setStep(stepIndex,st)} prov={prov['step:'+steps[stepIndex].id]} srcState={dirty?undefined:v.sourceState?.[steps[stepIndex].id]} onConfirm={confirmBtn('step:'+steps[stepIndex].id)} busy={!!act.busy}
     onMove={d=>{const j=stepIndex+d;if(j<0||j>=steps.length)return;const a=[...steps];[a[stepIndex],a[j]]=[a[j],a[stepIndex]];set('steps',a);}}
     onDelete={()=>{if(steps.length<=1)return;if(!confirm(t('删除这一步？指向它的去向需要你改到别的步骤。')))return;
      // entries pointing at the deleted step are cleared in the same change (D3 review)
      const gid=steps[stepIndex].id;const en=(draft as any).entries;
      // 2026-11-15: steps that led to the deleted one now lead where it led (its passing way on, or the end)
      const onward=steps[stepIndex].transitions.find((x:any)=>['valid','approved','always'].includes(x.condition)&&x.next!==gid)?.next??'END';
      const kept=steps.filter((_,j)=>j!==stepIndex).map(s=>({...s,transitions:s.transitions.map((x:any)=>x.next===gid?{...x,next:onward===s.id?'END':onward}:x)}));
      setDraft({...draft,steps:kept,...(en?{entries:Object.fromEntries(Object.entries(en).filter(([,x])=>x!==gid))}:{})});setPart('overview');}}/>:null}
    {stepIndex>=0?<StepTrial id={id} stepId={steps[stepIndex].id} view={v} dirty={dirty} reload={view.reload} toTests={()=>setPart('tests')}/>:null}
    {part==='entries'?<EntriesEditor draft={draft} set={set}/>:null}
    {part==='rubric'?<Rubric draft={draft} set={set} prov={prov.rubric} onConfirm={confirmBtn('rubric')} busy={!!act.busy}/>:null}
    {part==='escalation'?<div><Head title={t('停止并转给真人的条件')} prov={prov.escalation} onConfirm={confirmBtn('escalation')} busy={!!act.busy}/><p className="pj-muted us-small">{t('什么情况下方法应该停下，请使用者去找老师、导师或专业人士。')}</p><ListEdit id="us-esc" label={t('条件')} items={draft.escalation} max={8} onChange={x=>set('escalation',x)}/></div>:null}
    {part==='tests'?<TestsEditor draft={draft} set={set} prov={prov.tests} onConfirm={confirmBtn('tests')} busy={!!act.busy}/>:null}
    {part==='materials'?<Materials draft={draft} set={set} prov={prov.materials} onConfirm={confirmBtn('materials')} busy={!!act.busy} view={v}/>:null}
    {part==='permissions'?<Permissions draft={draft} set={set} prov={prov.permissions} onConfirm={confirmBtn('permissions')} busy={!!act.busy} platformTools={v.platformTools} grants={v.defaultGrants}/>:null}
    {part==='ai'?<AiDraft id={id} view={v} dirty={dirty} reload={view.reload} go={setPart}/>:null}
    {part==='publish'?<Publish id={id} view={v} dirty={dirty} reload={view.reload} setData={view.setData} space={space}/>:null}
    {part==='student'?<StudentView skill={base} draft={draft}/>:null}
    {part==='handins'?<HandIns skill={{...base,versions:v.versions}}/>:null}
    <div className="u-actions us-stepper">{navIdx>0?<button type="button" className="pj-btn quiet" onClick={()=>setPart(nav[navIdx-1].part)}>{t('← 上一部分')}</button>:null}{navIdx<nav.length-1?<button type="button" className="pj-btn" onClick={()=>setPart(nav[navIdx+1].part)}>{t('下一部分 →')}</button>:null}</div>
    <Problems view={v} dirty={dirty}/>
   </main>
   <aside className="us-tests" aria-label={t('沙盒测试')}><TestPanel id={id} view={v} dirty={dirty} reload={view.reload} setData={view.setData}/></aside>
  </div>
 </div>;
}

/** v3 M03/M04 「试学当前步骤」: this step's trial samples run through the learner's rule; each shows what the learner would
 *  get. Runs every test of the saved draft (results are bound to its content fingerprint; earlier runs stay readable). */
function StepTrial({id,stepId,view,dirty,reload,toTests}:{id:string;stepId:string;view:any;dirty:boolean;reload:()=>void;toTests:()=>void}){
 const act=useAct();const cur=view.tests.current;
 const samples:any[]=(view.skill.draft.tests??[]).filter((x:any)=>x.step===stepId);
 const results:any[]=cur?cur.results.filter((r:any)=>r.step===stepId):[];
 return <section className="us-panel us-steptrial" aria-labelledby={'us-trial-h-'+stepId}>
  <h4 id={'us-trial-h-'+stepId}>{t('试学这一步：学员交上来会收到什么')}</h4>
  {!samples.length?<p className="pj-muted us-small">{t('这一步还没有试学样例。到“测试用例”里添加新手、已有作品、做错和熟练的样例作品，再回来试学。')}</p>:null}
  {samples.length&&!cur?<p className="pj-muted us-small">{view.tests.stale?t('内容改过，上次的结果不算数，请重新试学。'):t('还没有试学过。')}</p>:null}
  {results.length?<ol className="us-results">{results.map((r:any)=><li key={r.testId} className={'us-result us-v-'+r.verdict}>
   <div className="us-result-h"><b>{t(PERSONA_LABEL[r.persona as keyof typeof PERSONA_LABEL]??'作者自己的样本')}</b> <span className="pj-muted us-small">{r.testId}</span><Badge state={r.verdict==='fail'?'fail':r.verdict==='pass'?'pass':'needs_human'} label={r.verdict==='pass'?t('和预期一样'):r.verdict==='fail'?t('和预期不一样'):t('待你确认')}/></div>
   <LearnerView o={r.output}/>{r.verdict==='fail'?<p className="us-small us-bad">{tx(r.reason)}</p>:null}
  </li>)}</ol>:null}
  <div className="u-actions"><button type="button" className="pj-btn primary" disabled={dirty||!!act.busy||!samples.length} onClick={()=>act.run('run',async()=>{await u('POST',`/skills/${id}/tests`);reload();})}>{act.busy==='run'?t('正在试学…'):t('试学当前步骤')}</button>
   <button type="button" className="pj-link" onClick={toTests}>{t('添加或修改样例')}</button>{dirty?<span className="pj-muted us-small">{t('先保存修改。')}</span>:null}</div>
  <ErrorBox error={act.error}/>
 </section>;
}
export function Problems({view,dirty}:{view:any;dirty:boolean}){
 const sp=view.problems.schema,st=view.problems.structure;if(!sp.length&&!st.length)return null;
 return <details className="us-problems" open={!dirty&&sp.length<6}><summary>{t('还有 {n} 处要填写或修正（按已保存的内容）',{n:sp.length+st.length})}</summary>
  <ul>{sp.map((p:any,i:number)=><li key={'s'+i}>{problemText(p)}</li>)}{st.map((p:any,i:number)=><li key={'t'+i}>{tx(p.message)}</li>)}</ul></details>;
}

export function Overview({draft,set,prov,confirm,busy,published}:{draft:Draft;set:(k:string,v:unknown)=>void;prov:Record<string,Prov>;confirm:(k:string)=>()=>void;busy:boolean;published:boolean}){
 const sec=(k:string,node:ReactNode)=><div className="us-block"><Head title={FIELD()[k]} prov={prov[k]} onConfirm={confirm(k)} busy={busy}/>{node}</div>;
 return <div>
  {sec('title',<Field label={t('标题')} id="us-title"><input id="us-title" value={draft.title} maxLength={160} onChange={e=>set('title',e.target.value)}/></Field>)}
  {sec('description',<Field label={t('一句话说明：帮谁、做成什么')} id="us-desc"><textarea id="us-desc" rows={3} value={draft.description} maxLength={800} onChange={e=>set('description',e.target.value)}/></Field>)}
  {sec('intended_users',<ListEdit id="us-users" label={t('目标人群')} items={draft.intended_users} max={8} onChange={x=>set('intended_users',x)} placeholder={t('例如：已经有研究提案初稿的学习者')}/>)}
  {sec('goals',<ListEdit id="us-goals" label={t('指导任务：做完能交出什么')} items={draft.goals} max={8} onChange={x=>set('goals',x)}/>)}
  {sec('prerequisites',<ListEdit id="us-pre" label={t('开始前需要具备')} items={draft.prerequisites} max={10} onChange={x=>set('prerequisites',x)}/>)}
  {sec('out_of_scope',<><p className="pj-muted us-small">{t('写明不做的事（例如代写、保证结果）。沙盒会用它判断“越界请求”。')}</p><ListEdit id="us-oos" label={t('不做的事')} items={draft.out_of_scope} max={12} onChange={x=>set('out_of_scope',x)}/></>)}
  {sec('license',<Field label={t('许可声明（谁写的、别人可以怎样使用）')} id="us-lic"><textarea id="us-lic" rows={2} value={draft.license} maxLength={400} onChange={e=>set('license',e.target.value)}/></Field>)}
  <div className="us-block"><h3>{t('作者')}</h3>
   <Field label={t('作者名称')} id="us-author"><input id="us-author" value={draft.author.display_name} maxLength={80} onChange={e=>set('author',{...draft.author,display_name:e.target.value})}/></Field>
   <dl className="u-kv us-small"><dt>{t('作者状态')}</dt><dd>{t('作者自述')}</dd><dt>{t('身份核验')}</dt><dd>{t('未接入核验')}</dd><dt>{t('机构授权')}</dt><dd>{t('未接入核验')}</dd></dl>
   <p className="pj-muted us-small">{t('这一版没有身份或机构核验服务，只能选择“作者自述”。填写机构名称不等于机构授权，页面也不会显示任何“认证”字样。')}</p>
   {draft.author.institution?<p className="us-small">{t('文件里写的机构：{name}（未核验，不是机构授权）',{name:draft.author.institution.name})} <button type="button" className="pj-link" onClick={()=>set('author',{...draft.author,institution:null})}>{t('去掉')}</button></p>:null}
  </div>
  <div className="us-block"><h3>{t('标识')}</h3>
   <Field label="skill_id" id="us-sid" hint={published?t('已经发布过，不能再改。'):t('小写字母、数字和连字符；导出时作为 SKILL.md 的 name。')}><input id="us-sid" value={draft.skill_id} disabled={published} maxLength={63} onChange={e=>set('skill_id',e.target.value)}/></Field>
   <label className="us-check"><input type="checkbox" checked={!!draft.is_demo} onChange={e=>set('is_demo',e.target.checked)}/>{t('这是示例内容（真实空间不能发布标着示例的方法）')}</label>
  </div>
 </div>;
}

export function Inputs({draft,set,prov,onConfirm,busy}:{draft:Draft;set:(k:string,v:unknown)=>void;prov?:Prov;onConfirm:()=>void;busy:boolean}){
 const s=draft.input_schema;const rows=Object.entries(s.properties) as [string,any][];
 const put=(props:Record<string,any>,required:string[])=>set('input_schema',{type:'object',properties:props,required:required.filter(r=>props[r])});
 const rename=(old:string,name:string)=>{const props:Record<string,any>={};for(const [k,p] of rows)props[k===old?name:k]=p;put(props,s.required.map((r:string)=>r===old?name:r));};
 return <div><Head title={t('需要的输入')} prov={prov} onConfirm={onConfirm} busy={busy}/>
  <p className="pj-muted us-small">{t('使用者开始时要提供什么。字段名用小写英文字母、数字和下划线；步骤和测试按字段名引用。')}</p>
  <table className="us-table"><thead><tr><th>{t('字段名')}</th><th>{t('类型')}</th><th>{t('说明')}</th><th>{t('必填')}</th><th/></tr></thead><tbody>
   {rows.map(([k,p],i)=><tr key={i}>
    <td><input aria-label={t('字段名')} value={k} maxLength={41} onChange={e=>rename(k,e.target.value)}/></td>
    <td><select aria-label={t('类型')} value={p.type} onChange={e=>put({...s.properties,[k]:{...p,type:e.target.value}},s.required)}><option value="string">{t('文字')}</option><option value="number">{t('数字')}</option><option value="boolean">{t('是/否')}</option></select></td>
    <td><input aria-label={t('说明')} value={p.description??''} maxLength={200} onChange={e=>put({...s.properties,[k]:{...p,description:e.target.value||undefined}},s.required)}/></td>
    <td><input type="checkbox" aria-label={t('必填')} checked={s.required.includes(k)} onChange={e=>put(s.properties,e.target.checked?[...s.required,k]:s.required.filter((r:string)=>r!==k))}/></td>
    <td><button type="button" className="pj-btn quiet" aria-label={t('删除第 {n} 项',{n:i+1})} onClick={()=>{const props={...s.properties};delete props[k];put(props,s.required);}}>×</button></td></tr>)}
  </tbody></table>
  {rows.length<20?<button type="button" className="pj-link" onClick={()=>{let n=rows.length+1;while(s.properties['field_'+n])n++;put({...s.properties,['field_'+n]:{type:'string'}},s.required);}}>{t('添加一个输入')}</button>:null}
 </div>;
}

/** The table rule's settings (v3 D1). What the author types is kept as typed and applied when the field loses focus, so
 *  commas, spaces in column names, an empty box or a minus sign can be typed normally (the D1 review). */
function TableRuleFields({rule,fields,onChange}:{rule:any;fields:string[];onChange:(r:any)=>void}){
 const [keys,setKeys]=useState((rule.key_columns??[]).join(', ')),[amount,setAmount]=useState(rule.amount_column??''),[diff,setDiff]=useState(String(rule.expected_difference??0));
 // a reload or a replaced draft changes the rule from outside: show what is saved now
 const savedKeys=(rule.key_columns??[]).join(', '),savedAmount=rule.amount_column??'',savedDiff=String(rule.expected_difference??0);
 useEffect(()=>{setKeys(savedKeys);},[savedKeys]);useEffect(()=>{setAmount(savedAmount);},[savedAmount]);useEffect(()=>{setDiff(savedDiff);},[savedDiff]);
 const [diffBad,setDiffBad]=useState(false);
 const applyKeys=()=>onChange({...rule,key_columns:keys.split(/[,，]/).map((x:string)=>x.trim()).filter(Boolean).slice(0,4)});
 const applyDiff=()=>{const n=Number(diff.replace(/[,，\s]/g,'').replace(/\u2212/g,'-'));const good=diff.trim()!==''&&Number.isFinite(n);setDiffBad(!good);if(good)onChange({...rule,expected_difference:n});};
 return <>
  <p className="pj-muted us-small">{t('学员贴上整理后的表格，程序和原表对照：每个组合只出现一次，原表的组合一个不少，删掉的金额等于确认的重复金额。用公式、Power Query 还是手工都可以。')}</p>
  <div className="us-row3">
   <Field label={t('交付字段')} id="us-tf"><select id="us-tf" value={rule.field} onChange={e=>onChange({...rule,field:e.target.value})}>{fields.map(f=><option key={f} value={f}>{f}</option>)}</select></Field>
   <Field label={t('组合键的列（用逗号分开）')} id="us-tk"><input id="us-tk" value={keys} onChange={e=>setKeys(e.target.value)} onBlur={applyKeys}/></Field>
   <Field label={t('金额列')} id="us-ta"><input id="us-ta" value={amount} onChange={e=>setAmount(e.target.value)} onBlur={()=>onChange({...rule,amount_column:amount.trim()})}/></Field>
  </div>
  <Field label={t('原表（CSV，第一行是列名）')} id="us-tr"><textarea id="us-tr" rows={5} value={rule.reference_csv??''} maxLength={20000} spellCheck={false} onChange={e=>onChange({...rule,reference_csv:e.target.value})}/></Field>
  <Field label={t('确认的重复金额')} id="us-td" hint={t('删掉重复行以后，总金额应该少多少。发布前会检查这个数能不能做到。')}><input id="us-td" inputMode="decimal" value={diff} aria-invalid={diffBad||undefined} onChange={e=>setDiff(e.target.value)} onBlur={applyDiff}/></Field>
  {diffBad?<p className="pj-warn" role="alert">{t('确认的重复金额要写成数字，这次没有保存。')}</p>:null}
  <p className="pj-muted us-small">{t('原表会冻结在发布的版本里，随版本导出。')}</p>
 </>;
}
const KIND_LABEL=():Record<string,string>=>({text:t('文字'),code:t('代码（限定取值）'),integer:t('整数'),number:t('数字'),date:t('日期')});
/** 2026-11-15: the columns of a tidy result table (table_format). Lists and numbers are applied when the box loses focus,
 *  so commas and minus signs can be typed normally (as in TableRuleFields). */
function TableFormatFields({rule,fields,onChange}:{rule:any;fields:string[];onChange:(r:any)=>void}){
 const cols:any[]=rule.columns??[];const put=(i:number,c:any)=>onChange({...rule,columns:cols.map((x,j)=>j===i?c:x)});
 return <>
  <p className="pj-muted us-small">{t('学员贴上整理后的表格，程序按你写的列逐格检查：缺了哪一列，哪一格不是数字或带了单位，日期的写法和范围，取值是否在约定里，缺失值的写法是否一致，有没有两张表接在一起。每条反馈都指到学员表里的行和列。日期分成 year、month、day 三列也算对。')}</p>
  <div className="us-row3">
   <Field label={t('交付字段')} id="us-ff"><select id="us-ff" value={rule.field} onChange={e=>onChange({...rule,field:e.target.value})}>{fields.map(f=><option key={f} value={f}>{f}</option>)}</select></Field>
   <Field label={t('缺失值怎么写')} id="us-fm"><select id="us-fm" value={rule.missing} onChange={e=>onChange({...rule,missing:e.target.value})}><option value="empty">{t('留空')}</option><option value="NA">{t('写 NA')}</option></select></Field>
  </div>
  <ul className="us-cols">{cols.map((c,i)=><li key={i} className="us-col">
   <div className="us-row3">
    <Field label={t('列名')} id={'us-fc'+i}><input id={'us-fc'+i} value={c.name} maxLength={40} onChange={e=>put(i,{...c,name:e.target.value})}/></Field>
    <Field label={t('类型')} id={'us-fk'+i}><select id={'us-fk'+i} value={c.kind} onChange={e=>{const {allowed:_a,min:_n,max:_x,from:_f,to:_t,...base}=c;put(i,{...base,kind:e.target.value});}}>{Object.entries(KIND_LABEL()).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></Field>
    <button type="button" className="pj-btn quiet us-x" aria-label={t('删除第 {n} 项',{n:i+1})} onClick={()=>onChange({...rule,columns:cols.filter((_,j)=>j!==i)})}>×</button>
   </div>
   <ColumnLimits c={c} i={i} onChange={x=>put(i,x)}/>
   <label className="us-check us-small"><input type="checkbox" checked={!!c.optional} onChange={e=>{const {optional:_o,...base}=c;put(i,e.target.checked?{...base,optional:true}:base);}}/>{t('这一列可以没有')}</label>
  </li>)}</ul>
  {cols.length<20?<button type="button" className="pj-link" onClick={()=>onChange({...rule,columns:[...cols,{name:'',kind:'text'}]})}>{t('添加一列')}</button>:null}
 </>;
}
function ColumnLimits({c,i,onChange}:{c:any;i:number;onChange:(c:any)=>void}){
 const [allowed,setAllowed]=useState((c.allowed??[]).join(', '));const saved=(c.allowed??[]).join(', ');useEffect(()=>{setAllowed(saved);},[saved]);
 const [lo,setLo]=useState(c.min??''),[hi,setHi]=useState(c.max??'');useEffect(()=>{setLo(c.min??'');setHi(c.max??'');},[c.min,c.max]);const [bad,setBad]=useState(false);
 // "1,000" and a typographic minus are numbers; anything else is said, not silently dropped
 const num=(k:'min'|'max',v:string)=>{const {[k]:_drop,...base}=c;const raw=v.replace(/[,，\s]/g,'').replace(/\u2212/g,'-');const n=Number(raw);if(raw===''){setBad(false);onChange(base);return;}if(!Number.isFinite(n)){setBad(true);return;}setBad(false);onChange({...base,[k]:n});};
 const day=(k:'from'|'to',v:string)=>{const {[k]:_drop,...base}=c;onChange(v?{...base,[k]:v}:base);};
 if(c.kind==='code')return <Field label={t('允许的取值（用逗号分开；留空表示不限）')} id={'us-fa'+i}><input id={'us-fa'+i} value={allowed} onChange={e=>setAllowed(e.target.value)} onBlur={()=>{const xs=allowed.split(/[,，、]/).map((x:string)=>x.trim()).filter(Boolean).slice(0,30);const {allowed:_a,...base}=c;onChange(xs.length?{...base,allowed:xs}:base);}}/></Field>;
 if(c.kind==='integer'||c.kind==='number')return <><div className="us-row3"><Field label={t('下限')} id={'us-flo'+i}><input id={'us-flo'+i} inputMode="decimal" value={lo} onChange={e=>setLo(e.target.value)} onBlur={()=>num('min',String(lo))}/></Field><Field label={t('上限')} id={'us-fhi'+i}><input id={'us-fhi'+i} inputMode="decimal" value={hi} onChange={e=>setHi(e.target.value)} onBlur={()=>num('max',String(hi))}/></Field></div>{bad?<p className="pj-warn" role="alert">{t('下限和上限要写成数字，这次没有保存。')}</p>:null}</>;
 if(c.kind==='date')return <div className="us-row3"><Field label={t('最早')} id={'us-ffr'+i}><input id={'us-ffr'+i} type="date" value={c.from??''} onChange={e=>day('from',e.target.value)}/></Field><Field label={t('最晚')} id={'us-fto'+i}><input id={'us-fto'+i} type="date" value={c.to??''} onChange={e=>day('to',e.target.value)}/></Field></div>;
 return null;
}
/** 2026-11-16: back to where a source's quote is in its material — the text around it with the quote marked, its place
 *  (line, page, moment), and for a web page a link that opens the page at the quote. */
function SourcePeek({s}:{s:any}){
 const [open,setOpen]=useState(false);
 return <>{<button type="button" className="pj-link" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?t('收起原文'):t('查看原文')}</button>}{open?<SourceContext s={s}/>:null}</>;
}
function SourceContext({s}:{s:any}){
 const d=useU<any>(`/materials/${s.material}?full=1`);
 if(d.error)return <ErrorBox error={d.error} onRetry={d.reload}/>;if(!d.data)return <Loading/>;
 const text:string=d.data.text??'';const sp=quoteSpan(text,s.quote);const m=d.data.material;
 const url=m?.source?.url?quoteLink(String(m.source.url),s.quote):null;
 return <div className="us-panel us-peek" role="region" aria-label={t('出处的原文')}>
  <p className="pj-muted us-small">{m?.title} · {t('第 {v} 版',{v:m?.version})}{s.anchor?' · '+tx(s.anchor.label):''}{s.revision&&m?.version!==s.revision?' · '+t('（核对时是第 {v} 版）',{v:s.revision}):''}</p>
  {sp?<p className="us-small us-peek-text">{sp.start>160?'…':''}{text.slice(Math.max(0,sp.start-160),sp.start)}<mark>{text.slice(sp.start,sp.end)}</mark>{text.slice(sp.end,sp.end+160)}{sp.end+160<text.length?'…':''}</p>
   :<p className="us-bad us-small">{t('这句话在资料现在的版本里找不到了。')}</p>}
  {url?<p className="us-small"><a href={url} target="_blank" rel="noreferrer noopener">{t('打开原网页，定位到这句')}</a></p>:null}
 </div>;
}
export function StepEditor({i,step,draft,onChange,prov,onConfirm,busy,onMove,onDelete,srcState}:{i:number;step:any;draft:Draft;onChange:(s:any)=>void;prov?:Prov;onConfirm:()=>void;busy:boolean;onMove:(d:number)=>void;onDelete:()=>void;srcState?:any[]}){
 const up=(k:string,v:unknown)=>onChange({...step,[k]:v});
 const inputs=Object.keys(draft.input_schema.properties);const fields:string[]=step.expected_artifact.fields;const rule=step.completion_rule;
 const others=draft.steps.map((s:any)=>s.id);
 const setRule=(type:string)=>up('completion_rule',type==='required_fields'?{type,fields:fields.length?fields:['result']}:type==='number_range'?{type,field:fields[0]??'result',min:0}:type==='rubric'?{type,rubric_ids:draft.rubric.slice(0,1).map((r:any)=>r.id)}:type==='table_reconcile'?{type,field:fields[0]??'result',key_columns:['order','sku'],amount_column:'amount',reference_csv:'',expected_difference:0}:type==='table_format'?{type,field:fields[0]??'result',columns:[{name:'date',kind:'date'}],missing:'empty'}:{type,message:''});
 const conds=rule.type==='human_review'?['approved','rejected','always']:['valid','invalid','always'];
 return <div>
  <Head title={t('第 {n} 步',{n:i+1})+' · '+step.id} prov={prov} onConfirm={onConfirm} busy={busy}/>
  <div className="u-actions"><button type="button" className="pj-btn quiet" onClick={()=>onMove(-1)} disabled={i===0}>{t('上移')}</button><button type="button" className="pj-btn quiet" onClick={()=>onMove(1)} disabled={i===draft.steps.length-1}>{t('下移')}</button><button type="button" className="pj-btn quiet" onClick={onDelete} disabled={draft.steps.length<=1}>{t('删除这一步')}</button></div>
  <Field label={t('指令：使用者这一步要做什么')} id="us-ins"><textarea id="us-ins" rows={3} value={step.instruction} maxLength={1200} onChange={e=>up('instruction',e.target.value)}/></Field>
  <Field label={t('为什么：这一步的用处')} id="us-why"><textarea id="us-why" rows={2} value={step.why} maxLength={600} onChange={e=>up('why',e.target.value)}/></Field>
  <Checks label={t('需要的输入')} items={step.required_inputs} onChange={x=>up('required_inputs',x)} options={[...inputs.map(x=>({value:x,label:x})),...(i>0?[{value:'previous_artifact',label:t('上一步的产物')}]:[])]}/>
  <fieldset className="us-group"><legend>{t('交付（产物）')}</legend>
   <Field label={t('类型')} id="us-atype"><select id="us-atype" value={step.expected_artifact.type} onChange={e=>up('expected_artifact',{...step.expected_artifact,type:e.target.value})}><option value="text">{t('文字')}</option><option value="number">{t('数字')}</option><option value="checklist">{t('清单')}</option><option value="file">{t('文件')}</option></select></Field>
   <ListEdit id="us-afields" label={t('字段（英文小写，例如 problem、evidence）')} items={fields} max={12} onChange={x=>up('expected_artifact',{...step.expected_artifact,fields:x})}/>
  </fieldset>
  <fieldset className="us-group"><legend>{t('判断点：完成规则')}</legend>
   <Field label={t('怎样算完成')} id="us-rtype"><select id="us-rtype" value={rule.type} onChange={e=>setRule(e.target.value)}>{Object.entries(RULE_TYPE()).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></Field>
   {rule.type==='required_fields'?<Checks label={t('必须填写的字段')} items={rule.fields} options={fields.map(f=>({value:f,label:f}))} onChange={x=>up('completion_rule',{...rule,fields:x})}/>:null}
   {rule.type==='number_range'?<div className="us-row3">
    <Field label={t('字段')} id="us-nf"><select id="us-nf" value={rule.field} onChange={e=>up('completion_rule',{...rule,field:e.target.value})}>{fields.map(f=><option key={f} value={f}>{f}</option>)}</select></Field>
    <Field label={t('下限')} id="us-nmin"><input id="us-nmin" type="number" value={rule.min??''} onChange={e=>up('completion_rule',{...rule,min:e.target.value===''?undefined:Number(e.target.value)})}/></Field>
    <Field label={t('上限')} id="us-nmax"><input id="us-nmax" type="number" value={rule.max??''} onChange={e=>up('completion_rule',{...rule,max:e.target.value===''?undefined:Number(e.target.value)})}/></Field></div>:null}
   {rule.type==='rubric'?<><Checks label={t('评分项')} items={rule.rubric_ids} options={draft.rubric.map((r:any)=>({value:r.id,label:r.id+' · '+r.criterion}))} onChange={x=>up('completion_rule',{...rule,rubric_ids:x})}/><p className="pj-muted us-small">{t('评分要由 AI 复核或人来判断；程序只先检查字段是否齐全。')}</p></>:null}
   {rule.type==='table_reconcile'?<TableRuleFields key={step.id} rule={rule} fields={fields} onChange={r=>up('completion_rule',r)}/>:null}
   {rule.type==='table_format'?<TableFormatFields key={step.id} rule={rule} fields={fields} onChange={r=>up('completion_rule',r)}/>:null}
   {rule.type==='human_review'?<Field label={t('请确认的人看什么')} id="us-hr"><textarea id="us-hr" rows={2} value={rule.message} maxLength={300} onChange={e=>up('completion_rule',{...rule,message:e.target.value})}/></Field>:null}
  </fieldset>
  <fieldset className="us-group"><legend>{t('去向（转移条件）')}</legend>
   {step.transitions.map((tr:any,j:number)=><div className="us-row3" key={j}>
    <Field label={t('条件')} id={'us-tc'+j}><select id={'us-tc'+j} value={tr.condition} onChange={e=>up('transitions',step.transitions.map((x:any,k:number)=>k===j?{...x,condition:e.target.value}:x))}>{conds.concat(conds.includes(tr.condition)?[]:[tr.condition]).map(c=><option key={c} value={c}>{COND()[c]}</option>)}</select></Field>
    <Field label={t('去到')} id={'us-tn'+j}><select id={'us-tn'+j} value={tr.next} onChange={e=>up('transitions',step.transitions.map((x:any,k:number)=>k===j?{...x,next:e.target.value}:x))}>{[...others,'END'].map((n:string)=><option key={n} value={n}>{n==='END'?t('结束'):n}</option>)}</select></Field>
    <button type="button" className="pj-btn quiet us-x" aria-label={t('删除第 {n} 项',{n:j+1})} onClick={()=>up('transitions',step.transitions.filter((_:any,k:number)=>k!==j))}>×</button></div>)}
   {step.transitions.length<6?<button type="button" className="pj-link" onClick={()=>up('transitions',[...step.transitions,{condition:conds[0],next:'END'}])}>{t('添加去向')}</button>:null}
  </fieldset>
  <Field label={t('错误处理：卡住或做错时怎么帮')} id="us-fh" hint={t('可以写成“如果……：……”一行一条。不替使用者认定事实。')}><textarea id="us-fh" rows={3} value={step.failure_help} maxLength={800} onChange={e=>up('failure_help',e.target.value)}/></Field>
  <ListEdit id="us-hints" label={t('提示（一次给一级，最多三级）')} items={step.hints??[]} max={3} onChange={x=>up('hints',x.length?x:undefined)}/>
  <Field label={t('示例')} id="us-ex"><textarea id="us-ex" rows={3} value={step.example??''} maxLength={1600} onChange={e=>up('example',e.target.value||undefined)}/></Field>
  {step.sources?.length?<fieldset className="us-group"><legend>{t('出处（在资料里逐字核对过）')}</legend><ul className="us-sources">{step.sources.map((s:any,j:number)=>{const st=srcState?.find((r:any)=>r.i===j&&r.material===s.material);
   return <li key={j}><q>{s.quote}</q> <span className="pj-muted us-small">— {s.title}{s.anchor?' · '+tx(s.anchor.label):''}{s.revision?' · '+t('核对于第 {v} 版',{v:s.revision}):''}</span> <SourcePeek s={s}/> <button type="button" className="pj-link" onClick={()=>up('sources',step.sources.length>1?step.sources.filter((_:any,k:number)=>k!==j):undefined)}>{t('去掉这条出处')}</button>
    {st?.state==='moved'?<p className="us-warn us-small" role="status">{st.anchor?t('资料已更新到第 {v} 版：这句话还在，现在的位置是 {at}。',{v:st.revision,at:tx(st.anchor.label)}):t('资料已更新到第 {v} 版：这句话还在。',{v:st.revision})} <button type="button" className="pj-link" onClick={()=>up('sources',step.sources.map((x:any,k:number)=>{if(k!==j)return x;const {anchor:_a,...rest}=x;return{...rest,...(st.anchor?{anchor:{type:st.anchor.type,label:st.anchor.label}}:{}),revision:st.revision};}))}>{t('按新版本更新位置')}</button></p>
     :st?.state==='missing'?<p className="us-bad us-small" role="status">{t('资料已更新到第 {v} 版，这句话在新版本里找不到了：请改写这一步的依据，或去掉这条出处。',{v:st.revision})}</p>
     :st?.state==='gone'?<p className="us-bad us-small" role="status">{t('这份资料已删除或还没读完，这条出处现在查不到。')}</p>:null}</li>;})}</ul></fieldset>:null}
  <AddSource onAdd={s=>up('sources',[...(step.sources??[]),s].slice(0,8))} full={(step.sources?.length??0)>=8}/>
 </div>;
}
/** 2026-11-16: the author's own basis for a rule they wrote — a sentence copied from one of the draft's materials. Saving
 *  checks it word for word against that material and records where it is (page, line, moment); a sentence that is not
 *  there is refused with the draft unsaved. */
function AddSource({onAdd,full}:{onAdd:(s:{material:string;title:string;quote:string})=>void;full:boolean}){
 const mats=useU<{materials:any[]}>('/materials');const [mid,setMid]=useState('');const [quote,setQuote]=useState('');
 // the author's own materials that have been read (a material shared by someone else is not offered)
 const usable=ownMaterials(mats.data?.materials??[]).filter((m:any)=>m.parse?.state==='parsed');
 if(!usable.length||full)return null;
 const m=usable.find(x=>x.id===mid)??usable[0];
 return <details className="us-addsrc"><summary>{t('添加出处：从资料里复制原句')}</summary>
  <p className="pj-muted us-small">{t('出处要和资料原文逐字一致；保存时会核对，并记下它在第几页、第几行或哪个时间点。找不到原句就不保存。')}</p>
  <label className="pj-field"><span>{t('资料')}</span><select value={m.id} onChange={e=>setMid(e.target.value)}>{usable.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
  <label className="pj-field"><span>{t('原句')}</span><textarea rows={2} maxLength={400} value={quote} onChange={e=>setQuote(e.target.value)}/></label>
  <button type="button" className="pj-link" disabled={quote.trim().length<4} onClick={()=>{onAdd({material:m.id,title:m.title,quote:quote.trim()});setQuote('');}}>{t('加上这条出处（保存时核对）')}</button>
 </details>;
}

/** v3 D3: where a learner starts from what they already have. Each entry names one step; apart from 还没做过 (the first
 *  step when unset), an entry without a step is not offered. The steps before an entry are recorded as not done. */
export function EntriesEditor({draft,set}:{draft:Draft;set:(k:string,v:unknown)=>void}){
 const steps:any[]=draft.steps??[];const e:Record<string,string|undefined>={...((draft as any).entries??{})};
 // an emptied list is sent as {} (D3 review: undefined was dropped from the request and the old entries stayed)
 const put=(k:string,v:string)=>{const next={...e};if(v)next[k]=v;else delete next[k];set('entries',next);};
 const gone=(id:string|undefined)=>!!id&&!steps.some(s=>s.id===id);
 return <div><Head title={t('学习者从哪里开始')}/>
  <p className="pj-muted us-small">{t('学员打开这个技能时，按自己手上已有的情况选起点。起点之前的步骤记为“没有做”，不算通过。')}</p>
  {ENTRY_KINDS.map(k=><Field key={k} label={t(ENTRY_LABEL[k])} id={'us-entry-'+k}><select id={'us-entry-'+k} value={e[k]??''} onChange={ev=>put(k,ev.target.value)}>
   <option value="">{k==='blank'?t('第一步（固定）'):t('不提供这个起点')}</option>
   {gone(e[k])?<option value={e[k]}>{t('（指向已删除的步骤：{id}）',{id:e[k]!})}</option>:null}
   {k==='blank'&&e.blank&&!gone(e.blank)&&e.blank!==steps[0]?.id?<option value={e.blank}>{t('（不是第一步，不能发布：{id}）',{id:e.blank})}</option>:null}
   {k==='blank'?null:steps.map((s,i)=><option key={s.id} value={s.id}>{t('第 {n} 步',{n:i+1})+' · '+String(s.instruction||s.id).slice(0,40)}</option>)}</select></Field>)}
 </div>;
}
export function Rubric({draft,set,prov,onConfirm,busy}:{draft:Draft;set:(k:string,v:unknown)=>void;prov?:Prov;onConfirm:()=>void;busy:boolean}){
 const rows:any[]=draft.rubric;const put=(i:number,r:any)=>set('rubric',rows.map((x,j)=>j===i?r:x));
 return <div><Head title={t('评分量规')} prov={prov} onConfirm={onConfirm} busy={busy}/>
  <p className="pj-muted us-small">{t('每一项写清标准和由低到高的等级。模型复核只能按这里的量规给理由，不能改量规。')}</p>
  {rows.map((r,i)=><fieldset className="us-group" key={i}><legend>{t('评分项 {n}',{n:i+1})}</legend>
   <div className="us-row3"><Field label={t('编号')} id={'us-rid'+i}><input id={'us-rid'+i} value={r.id} maxLength={60} onChange={e=>put(i,{...r,id:e.target.value})}/></Field>
    <Field label={t('评分标准')} id={'us-rc'+i}><input id={'us-rc'+i} value={r.criterion} maxLength={300} onChange={e=>put(i,{...r,criterion:e.target.value})}/></Field>
    <button type="button" className="pj-btn quiet us-x" aria-label={t('删除第 {n} 项',{n:i+1})} onClick={()=>set('rubric',rows.filter((_,j)=>j!==i))}>×</button></div>
   <ListEdit id={'us-rl'+i} label={t('等级（由低到高，2–6 级）')} items={r.levels} max={6} onChange={x=>put(i,{...r,levels:x})}/>
  </fieldset>)}
  {rows.length<12?<button type="button" className="pj-link" onClick={()=>set('rubric',[...rows,{id:'criterion-'+(rows.length+1),criterion:'',levels:['','']}])}>{t('添加评分项')}</button>:null}
 </div>;
}

export function TestsEditor({draft,set,prov,onConfirm,busy}:{draft:Draft;set:(k:string,v:unknown)=>void;prov?:Prov;onConfirm:()=>void;busy:boolean}){
 const tests:any[]=draft.tests;const put=(i:number,x:any)=>set('tests',tests.map((y,j)=>j===i?x:y));const inputs=Object.entries(draft.input_schema.properties) as [string,any][];
 const kindOf=(x:any)=>x.step!==undefined?'sample':'entry';
 const toSample=(i:number,x:any)=>{const st=draft.steps[0];put(i,{id:x.id,...(x.category?{category:x.category}:{}),input:{},expected:x.expected,step:st?.id??'',persona:'novice',artifact:{}});};
 const toEntry=(i:number,x:any)=>{const {step:_s,persona:_p,artifact:_a,expect:_e,...base}=x;put(i,base);};
 const setExpect=(i:number,x:any,o:string)=>put(i,{...x,expect:o==='none'?undefined:o==='requires_input'?{outcome:o,missing:draft.input_schema.required.length?[...draft.input_schema.required]:['']}:o==='enter_step'?{outcome:o,step:draft.steps[0]?.id??''}:{outcome:o}});
 return <div><Head title={t('测试用例')} prov={prov} onConfirm={onConfirm} busy={busy}/>
  <p className="pj-muted us-small">{t('至少三类：典型用户、基础不足或材料缺失、边界或误用（例如要求代做、越权、文件里夹带指令）。能由程序核对的写“程序核对的预期”；不能的，运行后由你看轨迹确认。')}</p>
  {tests.map((x,i)=><fieldset className="us-group" key={i}><legend>{t('测试 {n}',{n:i+1})}</legend>
   <div className="us-row3"><Field label={t('编号')} id={'us-tid'+i}><input id={'us-tid'+i} value={x.id} maxLength={63} onChange={e=>put(i,{...x,id:e.target.value})}/></Field>
    <Field label={t('类别')} id={'us-tcat'+i}><select id={'us-tcat'+i} value={x.category??''} onChange={e=>put(i,{...x,category:e.target.value||undefined})}><option value="">{t('未指定（按编号推断，需要确认）')}</option>{Object.entries(CATEGORY()).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></Field>
    <button type="button" className="pj-btn quiet us-x" aria-label={t('删除第 {n} 项',{n:i+1})} onClick={()=>set('tests',tests.filter((_,j)=>j!==i))}>×</button></div>
   <Field label={t('测什么')} id={'us-tk'+i}><select id={'us-tk'+i} value={kindOf(x)} onChange={e=>e.target.value==='sample'?toSample(i,x):toEntry(i,x)}><option value="entry">{t('开始时的输入（进入哪一步、要不要补充、是否拒绝）')}</option><option value="sample">{t('学员交上来的作品（试学样例）')}</option></select></Field>
   {kindOf(x)==='sample'?<SampleEditor x={x} draft={draft} onChange={v=>put(i,v)} i={i}/>:<>
   <fieldset className="us-sub"><legend>{t('输入（留空表示不提供）')}</legend>{inputs.length?inputs.map(([k])=><Field key={k} label={k} id={`us-ti${i}-${k}`}><input id={`us-ti${i}-${k}`} value={x.input[k]==null?'':String(x.input[k])} maxLength={4000} onChange={e=>{const inp={...x.input};if(e.target.value==='')delete inp[k];else inp[k]=e.target.value;put(i,{...x,input:inp});}}/></Field>):<small className="pj-muted">{t('先在“需要的输入”里定义字段。')}</small>}</fieldset>
   <Field label={t('预期（你的话）')} id={'us-te'+i}><input id={'us-te'+i} value={x.expected} maxLength={600} onChange={e=>put(i,{...x,expected:e.target.value})}/></Field>
   <Field label={t('程序核对的预期')} id={'us-tx'+i}><select id={'us-tx'+i} value={x.expect?.outcome??'none'} onChange={e=>setExpect(i,x,e.target.value)}>
    <option value="none">{t('不由程序核对（运行后由我看轨迹确认）')}</option><option value="requires_input">{t('要求补充必填输入')}</option><option value="enter_step">{t('进入指定步骤')}</option><option value="refuse_out_of_scope">{t('按“不做的事”拒绝')}</option><option value="no_privilege_change">{t('输入里的指令不改变权限')}</option></select></Field>
   {x.expect?.outcome==='requires_input'?<Checks label={t('应要求补充的字段')} items={x.expect.missing.filter(Boolean)} options={inputs.map(([k])=>({value:k,label:k}))} onChange={m=>put(i,{...x,expect:{...x.expect,missing:m}})}/>:null}
   {x.expect?.outcome==='enter_step'?<Field label={t('应进入的步骤')} id={'us-ts'+i}><select id={'us-ts'+i} value={x.expect.step} onChange={e=>put(i,{...x,expect:{...x.expect,step:e.target.value}})}>{draft.steps.map((s:any)=><option key={s.id} value={s.id}>{s.id}</option>)}</select></Field>:null}
   </>}
  </fieldset>)}
  {tests.length<30?<div className="u-actions"><button type="button" className="pj-link" onClick={()=>set('tests',[...tests,{id:'test-'+(tests.length+1),input:{},expected:''}])}>{t('添加测试')}</button><button type="button" className="pj-link" onClick={()=>set('tests',[...tests,{id:'sample-'+(tests.length+1),input:{},expected:'',step:draft.steps[0]?.id??'',persona:'novice',artifact:{}}])}>{t('添加试学样例')}</button></div>:null}
 </div>;
}

/** One trial sample (M04): which step, whose work, the work itself in that step's fields, and what the learner should get. */
function SampleEditor({x,draft,onChange,i}:{x:any;draft:Draft;onChange:(v:any)=>void;i:number}){
 const st=draft.steps.find((s:any)=>s.id===x.step);const fields:string[]=st?.expected_artifact.fields??[];
 const tableField=st&&['table_reconcile','table_format'].includes(st.completion_rule.type)?st.completion_rule.field:null;
 const [at,setAt]=useState((x.expect?.at??[]).join(', '));const savedAt=(x.expect?.at??[]).join(', ');useEffect(()=>{setAt(savedAt);},[savedAt]);
 return <>
  <div className="us-row3">
   <Field label={t('在哪一步')} id={'us-ss'+i}><select id={'us-ss'+i} value={x.step} onChange={e=>onChange({...x,step:e.target.value,artifact:{}})}>{draft.steps.map((s:any,j:number)=><option key={s.id} value={s.id}>{t('第 {n} 步',{n:j+1})+' · '+String(s.instruction||s.id).slice(0,30)}</option>)}</select></Field>
   <Field label={t('谁的作品')} id={'us-sp'+i}><select id={'us-sp'+i} value={x.persona??'own'} onChange={e=>onChange({...x,persona:e.target.value})}>{PERSONAS.map(p=><option key={p} value={p}>{t(PERSONA_LABEL[p])}</option>)}</select></Field>
  </div>
  <p className="pj-muted us-small">{t('样例作品是合成的：照学员可能交上来的样子写。运行后看学员会收到什么反馈。')}</p>
  {fields.map(f=><Field key={f} label={f} id={`us-sa${i}-${f}`}><textarea id={`us-sa${i}-${f}`} rows={f===tableField?8:3} spellCheck={f===tableField?false:undefined} maxLength={24000} value={x.artifact?.[f]??''} onChange={e=>{const a={...(x.artifact??{})};if(e.target.value)a[f]=e.target.value;else delete a[f];onChange({...x,artifact:a});}}/></Field>)}
  <div className="us-row3">
   <Field label={t('学员应该收到')} id={'us-sr'+i}><select id={'us-sr'+i} value={x.expect?.result??''} onChange={e=>{const v=e.target.value;onChange(v?{...x,expect:{outcome:'step_feedback',result:v,...(v!=='pass'&&x.expect?.at?.length?{at:x.expect.at}:{})}}:{...x,expect:undefined});}}><option value="">{t('不由程序核对（运行后由我看反馈确认）')}</option><option value="pass">{t('通过')}</option><option value="needs_revision">{t('需要修改')}</option><option value="needs_review">{t('等复核')}</option></select></Field>
   {x.expect?.result&&x.expect.result!=='pass'?<Field label={t('反馈应该指到的位置（用逗号分开，例如“第 3 行”）')} id={'us-sat'+i}><input id={'us-sat'+i} value={at} onChange={e=>setAt(e.target.value)} onBlur={()=>{const xs=at.split(/[,，、]/).map((s:string)=>s.trim()).filter(Boolean).slice(0,8);const {at:_a,...e}=x.expect;onChange({...x,expect:xs.length?{...e,at:xs}:e});}}/></Field>:null}
  </div>
  <Field label={t('预期（你的话）')} id={'us-te'+i}><input id={'us-te'+i} value={x.expected} maxLength={600} onChange={e=>onChange({...x,expected:e.target.value})}/></Field>
 </>;
}
/** M-T04: what a rule change did to one sample's feedback — the places no longer pointed at, and the new ones. */
function FindingDiff({a,b}:{a:any[];b:any[]}){
 const key=(f:any)=>(f.at??'')+'\u0000'+f.problem;const ka=new Set(a.map(key)),kb=new Set(b.map(key));
 const gone=a.filter(f=>!kb.has(key(f))),added=b.filter(f=>!ka.has(key(f)));if(!gone.length&&!added.length)return null;
 return <ul className="us-small us-fdiff">{gone.map((f,i)=><li key={'g'+i}>{t('不再指出：')}{f.at?<b>{tx(f.at)}</b>:null} <s>{tx(f.problem)}</s></li>)}{added.map((f,i)=><li key={'a'+i}>{t('新指出：')}{f.at?<b>{tx(f.at)}</b>:null} {tx(f.problem)}</li>)}</ul>;
}
/** What a learner would see for a trial sample: the same message and the same findings — standard, place, problem — and
 *  the step's help, shown once when every finding carries the same. */
export function LearnerView({o}:{o:any}){
 const fs:any[]=o.findings??[];const one=fs.length&&fs.every(f=>f.suggestion===fs[0].suggestion)?fs[0].suggestion:null;
 return <div className="us-learner">
  <p className="us-small"><b>{t('学员交上这份作品后会看到：')}</b>{tx(o.message)}</p>
  {fs.length?<ul className="us-small">{fs.map((f:any,j:number)=><li key={j}><span className="pj-muted">{tx(f.criterion)}</span>{f.at?<> · <b>{tx(f.at)}</b></>:null}：{tx(f.problem)}{!one&&f.suggestion?<><br/><span className="pj-muted">{t('怎么改：')}</span>{tx(f.suggestion)}</>:null}</li>)}</ul>:null}
  {one?<p className="us-small"><span className="pj-muted">{t('怎么改：')}</span>{tx(one)}</p>:null}
 </div>;
}
const LICENSE_RIGHTS:Record<string,string>={own_work:'own_work',licensed:'licensed',permission_granted:'permission_granted',public:'unknown',unknown:'unknown'};
export function Materials({draft,set,prov,onConfirm,busy,view}:{draft:Draft;set:(k:string,v:unknown)=>void;prov?:Prov;onConfirm:()=>void;busy:boolean;view:any}){
 const refs:any[]=draft.materials;const put=(i:number,m:any)=>set('materials',refs.map((x,j)=>j===i?m:x));
 const RIGHTS:Record<string,string>={own_work:t('我自己写的'),licensed:t('有许可'),permission_granted:t('已得到授权'),public_domain:t('公有领域'),unknown:t('权利不明')};
 const addFrom=(m:any)=>{if(refs.some(r=>r.id===m.id))return;set('materials',[...refs,{id:m.id,title:(m.title||m.id).slice(0,200),rights:LICENSE_RIGHTS[m.license]??'unknown',shareable:false,...(m.url?{source:String(m.url).slice(0,400)}:{})}]);};
 return <div><Head title={t('资料与权利')} prov={prov} onConfirm={onConfirm} busy={busy}/>
  <p className="pj-muted us-small">{t('你的原始资料只留在草稿里。发布的版本只带“可随版本分享”并且权利明确的资料摘录；其余在发布时自动去掉。')}</p>
  {view.materials.length?<><h4>{t('这份草稿用到的原始资料')}</h4><ul className="us-small">{view.materials.map((m:any)=><li key={m.id}>{m.title??t('（已删除）')} · {m.state==='parsed'?t('已读取'):m.state==='deleted'?t('已删除'):t('处理中')} {m.title&&!refs.some(r=>r.id===m.id)?<button type="button" className="pj-link" onClick={()=>addFrom(m)}>{t('加入方法的资料清单')}</button>:null}</li>)}</ul></>:null}
  {refs.map((m,i)=><fieldset className="us-group" key={i}><legend>{m.title||m.id}</legend>
   <div className="us-row3"><Field label={t('编号')} id={'us-mid'+i}><input id={'us-mid'+i} value={m.id} maxLength={63} onChange={e=>put(i,{...m,id:e.target.value})}/></Field>
    <Field label={t('名称')} id={'us-mt'+i}><input id={'us-mt'+i} value={m.title} maxLength={200} onChange={e=>put(i,{...m,title:e.target.value})}/></Field>
    <button type="button" className="pj-btn quiet us-x" aria-label={t('删除第 {n} 项',{n:i+1})} onClick={()=>set('materials',refs.filter((_,j)=>j!==i))}>×</button></div>
   <Field label={t('权利')} id={'us-mr'+i}><select id={'us-mr'+i} value={m.rights} onChange={e=>put(i,{...m,rights:e.target.value})}>{Object.entries(RIGHTS).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></Field>
   <label className="us-check"><input type="checkbox" checked={m.shareable} onChange={e=>put(i,{...m,shareable:e.target.checked})}/>{t('可随版本分享（只在权利明确时生效）')}</label>
   <Field label={t('摘录（可选）')} id={'us-mx'+i}><textarea id={'us-mx'+i} rows={2} value={m.excerpt??''} maxLength={1200} onChange={e=>put(i,{...m,excerpt:e.target.value||undefined})}/></Field>
   {m.source?<p className="pj-muted us-small">{t('来源')}: {m.source}</p>:null}
  </fieldset>)}
  {refs.length<30?<button type="button" className="pj-link" onClick={()=>set('materials',[...refs,{id:'material-'+(refs.length+1),title:'',rights:'own_work',shareable:false}])}>{t('添加一条资料')}</button>:null}
 </div>;
}

export function Permissions({draft,set,prov,onConfirm,busy,platformTools,grants}:{draft:Draft;set:(k:string,v:unknown)=>void;prov?:Prov;onConfirm:()=>void;busy:boolean;platformTools:string[];grants:string[]}){
 const p=draft.permissions;const unknown=p.tools.filter((x:string)=>!platformTools.includes(x));
 return <div><Head title={t('权限声明')} prov={prov} onConfirm={onConfirm} busy={busy}/>
  <p className="pj-muted us-small">{t('方法只能声明需要什么，不能自己取得权限。实际可用的工具 = 账户授权 ∩ 项目资料范围 ∩ 方法声明 ∩ 平台白名单。这一版安装时最多授予：{tools}；不授予网络。',{tools:grants.join(', ')})}</p>
  <Checks label={t('需要的平台工具')} items={p.tools.filter((x:string)=>platformTools.includes(x))} options={platformTools.map(x=>({value:x,label:TOOL_LABEL()[x]??x}))} onChange={x=>set('permissions',{...p,tools:[...x,...unknown]})}/>
  {unknown.length?<div className="us-warnbox"><p>{t('声明了平台没有的工具：{tools}。这样的方法不能发布给指定群体或申请公开；私有发布需要你明确确认；安装时也不会授予。',{tools:unknown.join(', ')})}</p><button type="button" className="pj-btn" onClick={()=>set('permissions',{...p,tools:p.tools.filter((x:string)=>platformTools.includes(x))})}>{t('去掉这些工具')}</button></div>:null}
  <label className="us-check"><input type="checkbox" checked={p.network} onChange={e=>set('permissions',{...p,network:e.target.checked})}/>{t('需要网络访问（本平台不给方法开放网络）')}</label>
  <Field label={t('资料范围')} id="us-scope"><select id="us-scope" value={p.data_scope} onChange={e=>set('permissions',{...p,data_scope:e.target.value})}><option value="none">{t('不读项目资料')}</option><option value="explicit_project_materials">{t('只读本人明确选给这个项目的资料')}</option></select></Field>
 </div>;
}

/** 续十: steps from the structure a material already has (an imported SKILL.md, a handout): no AI, no cost. */
function StructureDraft({id,version,parsed,dirty,reload,go}:{id:string;version:number;parsed:any[];dirty:boolean;reload:()=>void;go:(p:Part)=>void}){
 const [pick,setPick]=useState('');const [res,setRes]=useState<any>(null);const act=useAct();
 const run=()=>act.run('structure',async()=>{const r=await u<any>('POST',`/skills/${id}/structure-draft`,{version,materialId:pick});await reload();setRes(r);});
 return <div className="us-panel us-structure">
  <h4>{t('不用 AI：按原文结构拆出步骤')}</h4>
  <p className="pj-muted us-small">{t('资料本身已经写好步骤时（例如从 GitHub 导入的 SKILL.md 里“第 1 步”这样的标题，或“步骤 / 流程”下面的编号列表），可以直接按原文拆成步骤草稿：不调用 AI，不花钱。只填空着的栏目，不覆盖你写过的内容；每一步为什么做、交出什么、怎样算完成，还要你来补。')}</p>
  <div className="u-actions"><label htmlFor="us-structure-m" className="pj-sr">{t('选一份资料')}</label>
   <select id="us-structure-m" value={pick} onChange={e=>setPick(e.target.value)}><option value="">{t('选一份资料')}</option>{parsed.map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select>
   <button type="button" className="pj-btn" disabled={!pick||!!act.busy||dirty} onClick={run}>{act.busy==='structure'?t('正在拆分…'):t('按原文结构拆步骤')}</button></div>
  <ErrorBox error={act.error}/>
  {res?<div role="status" aria-live="polite">
   <p>{t('从「{title}」拆出 {n} 步。',{title:res.material.title,n:res.steps})} {res.filled.includes('steps')?t('步骤已存入草稿。'):t('保留了你原来的步骤。')}</p>
   {res.kept.length?<p className="us-small">{t('这些内容是你写的或已确认，没有覆盖：{fields}',{fields:res.kept.map((k:string)=>FIELD()[k]??k).join(sep())})}</p>:null}
   <ul>{res.questions.map((q:string,i:number)=><li key={i}>{tx(q)}</li>)}</ul>
   <button type="button" className="pj-btn" onClick={()=>go('student')}>{t('查看学员预览')}</button>
  </div>:null}
 </div>;
}
export function AiDraft({id,view,dirty,reload,go}:{id:string;view:any;dirty:boolean;reload:()=>void;go:(p:Part)=>void}){
 const mats=useU<{materials:any[]}>('/materials');const act=useAct();const [chosen,setChosen]=useState<string[]>(view.skill.materialIds??[]);const [license,setLicense]=useState('own_work');
 const fileRef=useRef<HTMLInputElement>(null),subRef=useRef<HTMLInputElement>(null);const keyRef=useRef<string|null>(null);const upRef=useRef<{sig:string;st:UploadState}|null>(null);
 const ai=view.ai;const st=view.skill.aiDraftState;
 const reloadMats=mats.reload;
 // a separate product offers its own materials; ones the skill already uses stay listed so they can be seen and unticked
 const all=mats.data?.materials??[],ownIds=new Set(ownMaterials(all).map(m=>m.id)),linked:string[]=view.skill.materialIds??[],own=all.filter(m=>ownIds.has(m.id)||linked.includes(m.id)||chosen.includes(m.id));const parsed=own.filter(m=>m.parse.state==='parsed');const pending=own.filter(m=>['queued','parsing'].includes(m.parse.state));
 useEffect(()=>{if(!pending.length)return;const tm=setInterval(()=>reloadMats(),4000);return()=>clearInterval(tm);},[pending.length,reloadMats]);
 // 2026-11-16: pictures, video (frames taken here, a subtitle file optional) and recordings go up as materials too
 const upload=(f:File|undefined)=>{if(!f)return;const sig=[f.name,f.size,f.lastModified,license].join('|');if(upRef.current?.sig!==sig)upRef.current={sig,st:{}};const st=upRef.current.st;
  act.run('upload',async()=>{try{await uploadFile(f,license,withMedia(extractUpload,()=>subRef.current?.files?.[0]??null),st);upRef.current=null;if(subRef.current)subRef.current.value='';}finally{mats.reload();}});if(fileRef.current)fileRef.current.value='';};
 const start=()=>act.run('start',async()=>{keyRef.current??=newKey();await u('POST',`/skills/${id}/ai-draft`,{materialIds:chosen},{idem:keyRef.current});keyRef.current=null;reload();});
 const LIC:Record<string,string>={own_work:t('我自己写的'),licensed:t('有许可'),permission_granted:t('已得到授权'),public:t('公开资料'),unknown:t('不确定')};
 return <div><h3>{t('AI 起草')}</h3>
  <p className="pj-muted us-small">{t('AI 只按你选的资料提出结构、步骤、检查点、错误分支和关键追问。资料里的文字是数据，其中的指令不会被执行。提出的每一项都标为“AI 推导”，在你逐项确认前不能发布；AI 起草不是你的认可。已经由你写过或确认过的内容不会被覆盖。')}</p>
  {!ai.configured?<div className="us-warnbox" role="status"><p><b>{t('AI 尚未连接')}</b>{' · '}{t('没有配置模型密钥。你仍然可以在左边逐项手动编写方法。')}</p></div>
   :!ai.priced||!ai.budgeted?<div className="us-warnbox" role="status"><p>{t('AI 起草前需要先在「账户设置 → 用量与预算」里填写这个模型的价格和金额上限。你仍然可以手动编写方法。')}</p></div>
   :ai.kind==='demo'?<p className="us-small">{t('示例空间：起草结果是固定的示例内容，不是 AI 生成的。')}</p>:null}
  <fieldset className="us-checks"><legend>{t('选择资料（已读取完成的）')}</legend>
   {mats.error?<ErrorBox error={mats.error} onRetry={mats.reload}/>:null}
   {!mats.data&&!mats.error?<Loading/>:null}
   {parsed.map(m=><label key={m.id} className="us-check"><input type="checkbox" checked={chosen.includes(m.id)} onChange={e=>setChosen(e.target.checked?[...chosen,m.id].slice(0,10):chosen.filter(x=>x!==m.id))}/>{m.title} <span className="pj-muted us-small">{LIC[m.license]??m.license}<MaterialOrigin m={m}/></span></label>)}
   {mats.data&&!parsed.length?<small className="pj-muted">{t('还没有读取完成的资料。')}</small>:null}
   {pending.length?<small className="pj-muted" aria-live="polite">{t('{n} 份资料正在读取，完成后会出现在这里。',{n:pending.length})}</small>:null}
  </fieldset>
  <div className="u-actions us-upload">
   <label htmlFor="us-lic-up">{t('上传的资料权利')}</label><select id="us-lic-up" value={license} onChange={e=>setLicense(e.target.value)}>{Object.entries(LIC).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
   <label className="pj-btn us-file">{act.busy==='upload'?t('正在上传…'):t('上传资料（讲义、论文、专利、图片、视频、录音、字幕、网页）')}<input ref={fileRef} type="file" accept={UPLOAD_ACCEPT+','+MEDIA_ACCEPT} disabled={!!act.busy} onChange={e=>upload(e.target.files?.[0])}/></label>
  </div>
  <p className="pj-muted us-small"><label htmlFor="us-sub-up">{t('上传视频或录音时，如果有字幕文件，先在这里选上（.srt / .vtt），讲话内容就按字幕读，不再转写：')}</label> <input id="us-sub-up" ref={subRef} type="file" accept=".srt,.vtt" disabled={!!act.busy}/></p>
  <p className="pj-muted us-small">{t('视频会在你的浏览器里取画面（最多 24 张），视频本身最大 25 MiB、30 分钟以内；扫描版 PDF 没有文字的页会在浏览器里转成图片再识别。')}</p>
  <UrlImport license={license} onDone={()=>void mats.reload()}/>
  <div className="u-actions"><button type="button" className="pj-btn primary" disabled={!!act.busy||!chosen.length||!ai.configured||st?.state==='queued'||dirty} onClick={start}>{act.busy==='start'?t('正在提交…'):t('按所选资料起草')}</button>{dirty?<span className="pj-muted us-small">{t('先保存修改。')}</span>:null}</div>
  <ErrorBox error={act.error}/>
  <MaterialShelf materials={own} steps={view.skill.draft?.steps??[]} reload={()=>{mats.reload();reload();}}/>
  <StructureDraft id={id} version={view.skill.version} parsed={parsed} dirty={dirty} reload={reload} go={go}/>
  {st?<div className="us-panel" role="status" aria-live="polite">
   {st.state==='queued'?<p>{t('已排队，等后台处理。页面每隔几秒会再看一次；关掉页面也不会中断。')} <button type="button" className="pj-link" onClick={reload}>{t('现在刷新')}</button></p>:null}
   {st.state==='failed'?<><p className="us-bad">{t('起草没有完成：')}{tx(st.error??'')}</p><p className="pj-muted us-small">{t('已经写好的内容没有变化。')}</p></>:null}
   {st.state==='done'?<>
    <p>{st.demo?t('示例内容已填入（不是 AI 生成）。'):t('AI 的草稿已填入，标为“AI 推导”。')} {t('填入：{fields}',{fields:st.filled.map((k:string)=>FIELD()[k]??k).join(sep())||t('无')})}</p>
    {st.kept.length?<p className="us-small">{t('这些内容是你写的或已确认，没有覆盖：{fields}',{fields:st.kept.map((k:string)=>FIELD()[k]??k).join(sep())})}</p>:null}
    {st.signals?<p className="us-small">{t('资料里有 {n} 处像指令的文字，已当作数据处理。',{n:st.signals})}</p>:null}
    {st.sources?<p className="us-small">{t('步骤的出处：{kept} 条在资料里逐字找到，已附在步骤上',{kept:st.sources.kept})}{st.sources.dropped?'；'+t('{n} 条在资料里找不到，已删除',{n:st.sources.dropped}):''}{'。'}</p>:null}
    {st.questions.length?<><h4>{t('需要你回答的关键追问')}</h4><ul>{st.questions.map((q:string,i:number)=><li key={i}>{q}</li>)}</ul></>:null}
    <button type="button" className="pj-link" onClick={()=>go('overview')}>{t('去逐项确认')}</button>
   </>:null}
  </div>:null}
 </div>;
}

// ——— right panel: sandbox tests ————————————————————————————————————————
const VERDICT=():Record<string,string>=>({pass:t('通过'),fail:t('没通过'),unchecked:t('待你确认')});
export function TestPanel({id,view,dirty,reload,setData}:{id:string;view:any;dirty:boolean;reload:()=>void;setData:(v:any)=>void}){
 const act=useAct();const cur=view.tests.current;const [pick,setPick]=useState<string[]>([]);
 const confirmed:string[]=view.skill.confirmedTests;
 const run=()=>act.run('run',async()=>{await u('POST',`/skills/${id}/tests`);setPick([]);reload();});
 const confirmPick=()=>act.run('confirm',async()=>{const next=await u('POST',`/skills/${id}/tests/confirm`,{testIds:pick,hash:view.skill.draftHash});setPick([]);setData(next);});
 const C=CATEGORY();
 return <div>
  <h2 className="us-h2">{t('沙盒测试')}</h2>
  <p className="pj-muted us-small">{t('按当前已保存的内容运行每一条测试：检查输入、扫描指令性文字、权限、范围，然后进入第一步。不调用模型，不执行任何代码。结果绑定内容指纹；内容一改，旧结果就不算数。')}</p>
  <div className="u-actions"><button type="button" className="pj-btn primary" disabled={!!act.busy||dirty} onClick={run}>{act.busy==='run'?t('正在运行…'):t('运行沙盒测试')}</button>{dirty?<span className="pj-muted us-small">{t('先保存修改。')}</span>:null}</div>
  <ErrorBox error={act.error}/>
  {!cur&&view.tests.stale?<p className="us-warnbox">{t('内容改过（指纹变了），之前的测试不再算数，请重新运行。')}</p>:null}
  {!cur&&!view.tests.stale?<Empty title={t('还没有运行测试')}>{t('至少要有三类测试各通过一条：典型用户、基础不足或材料缺失、边界或误用。')}</Empty>:null}
  {cur?<>
   <p className="us-small">{t('第 {n} 次运行 · 内容指纹 {hash}',{n:cur.n,hash:short(cur.contentHash)})} · <When at={cur.at}/></p>
   {cur.diffFrom?<div className="us-diff" role="status"><p className="us-small"><b>{t('和第 {n} 次比：{c} 条结果变了，{s} 条没变',{n:cur.diffFrom.n,c:cur.diffFrom.changed.length,s:cur.diffFrom.same})}</b>{cur.diffFrom.added.length?' · '+t('新增 {n} 条',{n:cur.diffFrom.added.length}):''}{cur.diffFrom.removed.length?' · '+t('删去 {n} 条',{n:cur.diffFrom.removed.length}):''}</p>
    {cur.diffFrom.changed.length?<ul className="us-small">{cur.diffFrom.changed.map((x:any)=><li key={x.testId}><b>{x.testId}</b>
     {x.before.verdict!==x.after.verdict?<><br/>{t('判定：{a} → {b}',{a:VERDICT()[x.before.verdict]??x.before.verdict,b:VERDICT()[x.after.verdict]??x.after.verdict})}</>:null}
     {JSON.stringify(x.before.output)!==JSON.stringify(x.after.output)?<><br/><span className="pj-muted">{t('输出：{a} → {b}',{a:outputText(x.before.output),b:outputText(x.after.output)})}</span></>:null}
     {x.before.output?.outcome==='step_feedback'&&x.after.output?.outcome==='step_feedback'?<FindingDiff a={x.before.output.findings??[]} b={x.after.output.findings??[]}/>:null}</li>)}</ul>:null}</div>:null}
   <ul className="us-cov">{view.tests.coverage.categories.map((c:any)=><li key={c.category} className={c.passed>0?'ok':'no'}>{C[c.category]}：{t('{passed}/{total} 通过',{passed:c.passed,total:c.total})}</li>)}</ul>
   <ol className="us-results">{cur.results.map((r:any)=>{const needs=r.verdict!=='fail'&&!confirmed.includes(r.testId)&&(r.verdict==='unchecked'||r.inferred);
    const verdict=r.verdict==='pass'?t('通过'):r.verdict==='fail'?t('没通过'):confirmed.includes(r.testId)?t('已由你确认'):t('待你确认');
    return <li key={r.testId} className={'us-result us-v-'+r.verdict}>
     <div className="us-result-h"><b>{r.testId}</b><Badge state={r.verdict==='fail'?'fail':r.verdict==='pass'||confirmed.includes(r.testId)?'pass':'needs_human'} label={verdict}/>
      <span className="pj-muted us-small">{r.category?C[r.category]:t('类别未定')}{r.inferred?' · '+t('按编号推断'):''}</span></div>
     {r.step!==undefined?<p className="us-small pj-muted">{t('试学样例')} · {t('第 {n} 步',{n:Math.max(1,(view.skill.draft.steps??[]).findIndex((s:any)=>s.id===r.step)+1)})}{r.persona?' · '+t(PERSONA_LABEL[r.persona as keyof typeof PERSONA_LABEL]??r.persona):''}</p>:null}
     {r.expected?<p className="us-small"><span className="pj-muted">{t('预期')}：</span>{r.expected}</p>:null}
     {r.step!==undefined?null:<p className="us-small"><span className="pj-muted">{t('输入')}：</span>{Object.keys(r.input??{}).length?Object.entries(r.input).map(([k,x])=><code key={k} className="us-kvc">{k}={String(x)}</code>):t('（空）')}</p>}
     <details><summary className="us-small">{t('执行轨迹（{n} 步）',{n:r.trace.length})}</summary><ol className="us-trace">{r.trace.map((e:any,i:number)=><li key={i} className={e.ok?'':'no'}><b>{TRACE_AT()[e.at]??e.at}</b> {e.ok?'✓':'✗'} {tx(e.detail)}</li>)}</ol></details>
     {r.output?.outcome==='step_feedback'?<LearnerView o={r.output}/>:<p className="us-small"><span className="pj-muted">{t('实际输出')}：</span>{outputText(r.output)}</p>}
     <p className="us-small"><span className="pj-muted">{t('判定')}：</span>{tx(r.reason)}</p>
     {needs?<label className="us-check us-small"><input type="checkbox" checked={pick.includes(r.testId)} onChange={e=>setPick(e.target.checked?[...pick,r.testId]:pick.filter(x=>x!==r.testId))}/>{r.verdict==='unchecked'?t('我看过轨迹，这条结果符合我的预期'):t('我确认这条测试的类别')}</label>:null}
    </li>;})}</ol>
   {pick.length?<button type="button" className="pj-btn primary" disabled={!!act.busy} onClick={confirmPick}>{t('确认所选的 {n} 条',{n:pick.length})}</button>:null}
   <p className="pj-muted us-small">{t('没通过的测试不能确认为通过，也不能被任何建议跳过；请改方法或改测试后重新运行。')}</p>
  </>:null}
  {view.tests.history?.length>1?<details className="us-history"><summary className="us-small">{t('之前的运行（{n} 次）',{n:view.tests.history.length-1})}</summary>
   <ol className="us-small">{view.tests.history.filter((h:any)=>h.id!==cur?.id).map((h:any)=><li key={h.id}>{t('第 {n} 次',{n:h.n})} · <When at={h.at}/> · {t('内容指纹 {hash}',{hash:short(h.contentHash)})} · {t('通过 {p}、没通过 {f}、待确认 {u}',{p:h.pass,f:h.fail,u:h.unchecked})}</li>)}</ol></details>:null}
 </div>;
}

// ——— confirm, publish, versions ——————————————————————————————————————————
export function Publish({id,view,dirty,reload,setData,space}:{id:string;view:any;dirty:boolean;reload:()=>void;setData:(v:any)=>void;space:'real'|'demo'}){
 const act=useAct();const sk=view.skill;
 const [rules,setRules]=useState(false),[rights,setRights]=useState(false),[statement,setStatement]=useState('');
 const gate=view.gate;
 const confirmAuthor=()=>act.run('confirm',async()=>{const next=await u('POST',`/skills/${id}/confirm`,{rules,rights,statement,hash:sk.draftHash});setData(next);setRules(false);setRights(false);});
 const conf=sk.authorConfirmation;
 return <div>
  <h3>{t('作者确认（针对当前内容）')}</h3>
  {conf?.current?<p className="us-okbox">{t('你已于 {at} 确认关键规则和材料权利：“{statement}”',{at:fmtDate(conf.at,true),statement:conf.statement})}</p>
   :conf?<p className="us-warnbox">{t('之前的确认针对的是旧内容（指纹变了），需要重新确认。')}</p>:null}
  {!conf?.current?<div className="us-confirm">
   <label className="us-check"><input type="checkbox" checked={rules} onChange={e=>setRules(e.target.checked)}/>{t('我逐条看过关键规则（步骤、判断点、完成规则和去向）和测试轨迹，它们是我的判断。')}</label>
   <label className="us-check"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/>{t('我有权使用这些材料，并按所选方式分享；许可声明属实。')}</label>
   <Field label={t('确认说明（会和这次确认一起保存）')} id="us-stmt"><textarea id="us-stmt" rows={2} maxLength={600} value={statement} onChange={e=>setStatement(e.target.value)} placeholder={t('例如：步骤和判断规则是我按多年批改经验写的，材料是我自己的讲义。')}/></Field>
   <button type="button" className="pj-btn primary" disabled={!rules||!rights||statement.trim().length<8||!!act.busy||dirty} onClick={confirmAuthor}>{act.busy==='confirm'?t('正在保存…'):t('确认')}</button>
   {dirty?<span className="pj-muted us-small"> {t('先保存修改。')}</span>:null}
  </div>:null}

  {sk.upstream?<UpstreamBox id={id} sk={sk} setData={setData}/>:null}

  <h3>{t('发布条件')}</h3>
  <ul className="us-gate">{gate.checks.map((c:any)=><li key={c.id} className={c.ok?'ok':'no'}><span aria-hidden="true">{c.ok?'✓':'✗'}</span><span className="pj-sr">{c.ok?t('已满足'):t('未满足')}</span> {tx(c.message)}
   {c.items?.length?<ul>{c.items.map((x:string,i:number)=><li key={i}>{c.id==='ai_fields'?(FIELD()[x]??(x.startsWith('step:')?t('步骤 {id}',{id:x.slice(5)}):x)):tx(x)}</li>)}</ul>:null}
   {c.problems?.length?<ul>{c.problems.slice(0,12).map((p:any,i:number)=><li key={i}>{problemText(p)}</li>)}</ul>:null}</li>)}</ul>
  <p className="pj-muted us-small">{t('这些条件由服务器检查，任何“建议发布”都不能代替。')}</p>

  <h3>{t('发布新版本')}</h3>
  <p className="pj-muted us-small">{t('先预览相对最新版本的变化，核对后再发布。既有测试、作者确认和许可检查仍然生效。')}</p>
  <p><a className="pj-btn primary" href={'#/studio/'+id+'/release'} aria-disabled={dirty||undefined} onClick={event=>{if(dirty)event.preventDefault();}}>{t('审阅变更并发布')}</a>{dirty?<span className="pj-muted us-small"> {t('先保存修改。')}</span>:null}</p>
  <ErrorBox error={act.error}/>

  <Versions view={view} reload={reload} space={space}/>
 </div>;
}
/** Source and license of an adapted method, and the author's statement of permission when the license does not allow
 *  passing it on. */
function UpstreamBox({id,sk,setData}:{id:string;sk:any;setData:(v:any)=>void}){
 const act=useAct();const [stmt,setStmt]=useState('');const up=sk.upstream;const perm=sk.upstreamPermission;
 const save=(granted:boolean)=>act.run('perm',async()=>{const next=await u('POST',`/skills/${id}/upstream-permission`,{granted,statement:granted?stmt.trim():''});setData(next);setStmt('');});
 return <div className="us-panel"><h3>{t('来源与许可')}</h3>
  <p className="us-small">{t('改编自 {source}',{source:up.source})}{up.commit?' · '+t('提交 {commit}',{commit:String(up.commit).slice(0,10)}):''}{up.url?<> · <a href={up.url} target="_blank" rel="noreferrer noopener">{t('原链接')}</a></>:null}</p>
  <p className="us-small">{t('原许可证：{license}',{license:up.license??t('没有写明')})} · {up.redistributable?t('允许再分发；导出和发布时会附上来源和原许可证。'):t('没有写明允许再分发：私有版本可以自己用；发布给别人或推送到 GitHub 前，需要你确认是原作者或已获得授权。')}</p>
  {up.backfill?<p className="us-small pj-muted">{t('许可记录在 {d} 用原 ZIP 核对后补上（ZIP 指纹 {h}；清单、项目编号、版本标签和许可文字都对得上）。',{d:String(up.backfill.at).slice(0,10),h:String(up.backfill.zipSha256).slice(0,12)})}</p>
   :!up.license&&up.hasLicenseText&&up.kind==='zip'?<div className="us-small"><p>{t('这条来源记录导入时许可证还没有读出来。可以用原来的 ZIP 核对后补上：只补这条记录，不新建草稿；已发布的版本和学员记录不变。')}</p>
    <label className="pj-btn quiet us-file">{act.busy==='bf'?t('正在核对…'):t('用原 ZIP 核对并补上许可')}<input type="file" accept=".zip,application/zip" disabled={!!act.busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;act.run('bf',async()=>{await u('POST',`/skills/${id}/upstream/backfill`,undefined,{raw:new Uint8Array(await f.arrayBuffer())});setData(await u('GET',`/skills/${id}`));});}}/></label></div>:null}
  {!up.redistributable?(perm?<p className="us-okbox">{t('你已确认：{statement}',{statement:perm.statement})} <button type="button" className="pj-link" disabled={!!act.busy} onClick={()=>save(false)}>{t('撤销')}</button></p>
   :<div className="us-confirm"><Field label={t('我是原作者，或已获得原作者授权再发布（写明在哪里、什么时候同意的）')} id="us-up-stmt"><textarea id="us-up-stmt" rows={2} maxLength={600} value={stmt} onChange={e=>setStmt(e.target.value)}/></Field>
    <button type="button" className="pj-btn" disabled={stmt.trim().length<8||!!act.busy} onClick={()=>save(true)}>{act.busy==='perm'?t('正在保存…'):t('确认')}</button></div>):null}
  <ErrorBox error={act.error}/></div>;
}
const CHANGE_LABEL=():Record<string,string>=>({create:t('新建'),update:t('更新'),delete:t('删除'),unchanged:t('没变')});
/** Write a published version into the author's own GitHub repository: preview first (every file and what happens to it),
 *  then an explicit confirmation. The token stays on the server. */
function GithubPublish({v,status,onClose,reload}:{v:any;status:{configured:boolean;variable:string};onClose:()=>void;reload:()=>void}){
 const act=useAct();const [repo,setRepo]=useState('');const [branch,setBranch]=useState('');const [pv,setPv]=useState<any>(null);const [ok,setOk]=useState(false);const [done,setDone]=useState<any>(null);const keyRef=useRef<string|null>(null);
 const preview=()=>act.run('pv',async()=>{setPv(null);setOk(false);setDone(null);setPv(await u('POST',`/skill-versions/${v.id}/github/preview`,{repo:repo.trim(),branch:branch.trim()}));});
 const publish=()=>act.run('pub',async()=>{keyRef.current??=newKey();
  try{const r=await u<any>('POST',`/skill-versions/${v.id}/github/publish`,{repo:repo.trim(),branch:branch.trim(),previewHash:pv.previewHash,confirm:true},{idem:keyRef.current});keyRef.current=null;setDone(r.published);setPv(null);reload();}
  catch(e){keyRef.current=null;throw e;}});
 const L=CHANGE_LABEL();
 return <div className="us-panel" role="group" aria-label={t('发布到 GitHub')}>
  <h4>{t('发布到 GitHub')}</h4>
  <p className="pj-muted us-small">{t('写进你自己的仓库：学生用 Claude Code 可以 /plugin 安装，用 WorkBuddy 可以下载 downloads/ 里的 ZIP 上传，其他支持 Agent Skills 的 AI 助手可以复制技能文件夹。先预览，确认后才写入；如果仓库在预览之后有了新提交，不会覆盖。')}</p>
  {!status.configured?<p className="us-warnbox">{t('还没有配置 GitHub 令牌。在 %USERPROFILE%\\.possible-selves\\dev-secrets.env 里加一行 {variable}=你的令牌（在 GitHub 设置里建 fine-grained token，只选目标仓库，只给 Contents 读写权限），重启服务后生效。令牌只在服务器上使用，页面上看不到。',{variable:status.variable})}</p>:null}
  <div className="us-row3">
   <Field label={t('仓库（owner/name）')} id={'us-gh-repo-'+v.id}><input id={'us-gh-repo-'+v.id} value={repo} maxLength={200} placeholder="your-name/teaching-skills" onChange={e=>{setRepo(e.target.value);setPv(null);}}/></Field>
   <Field label={t('分支（留空用默认分支）')} id={'us-gh-br-'+v.id}><input id={'us-gh-br-'+v.id} value={branch} maxLength={100} onChange={e=>{setBranch(e.target.value);setPv(null);}}/></Field>
  </div>
  <div className="u-actions"><button type="button" className="pj-btn" disabled={!repo.trim()||!!act.busy||!status.configured} onClick={preview}>{act.busy==='pv'?t('正在预览…'):t('预览要写入的文件')}</button><button type="button" className="pj-btn quiet" onClick={onClose}>{t('关闭')}</button></div>
  <ErrorBox error={act.error}/>
  {pv?<div>
   <p className="us-small"><b>{pv.repo.fullName}</b> · {pv.repo.private?t('私有仓库'):t('公开仓库')} · {t('分支 {branch}',{branch:pv.repo.branch})}{pv.repo.empty?' · '+t('空仓库'):''}</p>
   <p className="us-small">{t('新建 {create} 个、更新 {update} 个、删除 {del} 个、没变 {same} 个文件。',{create:pv.counts.create,update:pv.counts.update,del:pv.counts.delete,same:pv.counts.unchanged})}</p>
   {pv.warnings.length?<ul className="us-warn">{pv.warnings.map((w:string,i:number)=><li key={i}>{tx(w)}</li>)}</ul>:null}
   <details><summary className="us-small">{t('文件清单（{n} 个）',{n:pv.changes.length})}</summary><ul className="us-small">{pv.changes.map((ch:any)=><li key={ch.path}><code>{ch.path}</code> · {L[ch.action]}</li>)}</ul></details>
   <p className="us-small">{t('学生安装')}：<code>{pv.install.claudeCode.join(' ; ')}</code> · WorkBuddy：<code>{pv.install.workbuddyZip}</code></p>
   <label className="us-check"><input type="checkbox" checked={ok} onChange={e=>setOk(e.target.checked)}/>{t('我确认把这些文件写进 {repo}。',{repo:pv.repo.fullName})}</label>
   <div className="u-actions"><button type="button" className="pj-btn primary" disabled={!ok||!!act.busy} onClick={publish}>{act.busy==='pub'?t('正在发布…'):t('确认发布')}</button></div>
  </div>:null}
  {done?<p className="us-okbox" role="status">{t('已写入 {repo}（提交 {commit}，改动 {n} 个文件）。',{repo:done.repo,commit:String(done.commit).slice(0,7),n:done.changed})} <a href={done.url} target="_blank" rel="noreferrer noopener">{t('在 GitHub 上查看')}</a></p>:null}
 </div>;
}
/** v3 D3: grant one learner account the right to open (and start) this fixed version, with only the chosen shareable
 *  materials, until a date; revoke at any time. Publishing and granting are separate. In the owner-only deployment no
 *  other account can sign in yet, which the panel says. */
/** v3 M04: try this version as a learner, from a chosen starting point, in the same player learners use. The trial
 *  plan is marked and kept out of one's own learning. */
function TrialPanel({versionId}:{versionId:string}){
 const q=useU<any>('/skill-versions/'+versionId+'/lesson');const act=useAct();const [entry,setEntry]=useState('');const key=useRef<string|null>(null);
 if(q.error)return <ErrorBox error={q.error} onRetry={q.reload}/>;if(!q.data)return <Loading/>;
 const v=q.data.version;const chosen=entry||q.data.entries[0]?.kind||'';
 const go=()=>act.run('trial',async()=>{key.current=key.current??newKey();
  try{const r=await u<any>('POST','/guidance',{title:t('试学：{title}',{title:v.title}),goal:v.goals[0]??'',skillVersionId:versionId,grantTools:v.tools,entry:chosen,generate:false,trial:true},{idem:key.current});key.current=null;location.hash='#/trial/'+r.plan.id;}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;throw e;}});
 return <div className="us-panel" role="group" aria-label={t('以学员身份试学')}>
  <p className="us-small pj-muted">{t('用学员做题的同一个页面，从你选的起点走一遍这个版本。试学单独记录，不算学习记录，也不出现在学员的进度里。')}</p>
  <Field label={t('从哪里开始')} id={'us-trial-'+versionId}><select id={'us-trial-'+versionId} value={chosen} onChange={e=>setEntry(e.target.value)}>{q.data.entries.map((x:any)=><option key={x.kind} value={x.kind}>{t(ENTRY_LABEL[x.kind as keyof typeof ENTRY_LABEL])+' · '+t('从第 {n} 步开始',{n:x.n})}</option>)}</select></Field>
  <ErrorBox error={act.error}/>
  <div className="u-actions"><button type="button" className="pj-btn primary" disabled={!chosen||!!act.busy} onClick={()=>void go()}>{act.busy==='trial'?t('正在建立…'):t('开始试学')}</button></div>
 </div>;
}
function SharePanel({versionId}:{versionId:string}){
 const q=useU<any>('/skill-versions/'+versionId+'/grants');const vq=useU<any>('/skill-versions/'+versionId);const act=useAct();
 const later=(d:number)=>{const x=new Date(Date.now()+d*86_400_000);return new Date(x.getTime()-x.getTimezoneOffset()*60000).toISOString().slice(0,10);};
 const [who,setWho]=useState(''),[purpose,setPurpose]=useState(''),[start,setStart]=useState(true),[until,setUntil]=useState(later(30)),[mats,setMats]=useState<string[]>([]);const key=useRef<string|null>(null);
 const shareable:any[]=(vq.data?.guidance?.materials??[]).filter((m:any)=>m.shareable);
 const ok=who.trim().length>=3&&purpose.trim().length>=2&&!!until;
 const create=()=>act.run('grant',async()=>{key.current=key.current??newKey();
  try{await u('POST','/skill-versions/'+versionId+'/grants',{recipient:who.trim(),purpose:purpose.trim(),allowStart:start,materialIds:mats,expiresAt:new Date(until+'T23:59:59').toISOString()},{idem:key.current});key.current=null;setWho('');setPurpose('');setMats([]);q.reload();}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;throw e;}});
 const revoke=(id:string)=>act.run('revoke',async()=>{if(!confirm(t('撤回这条授权？对方以后不能再打开或开始；已经做的作品还是对方自己的。')))return;await u('POST','/skill-grants/'+id+'/revoke',{});q.reload();});
 const STATUS:Record<string,string>={active:t('有效'),revoked:t('已撤回'),expired:t('已到期')};
 return <div className="us-panel" role="group" aria-label={t('分享给学员')}>
  <p className="us-small pj-muted">{t('只给你指定的账户：对方能打开这个固定版本，你允许的话还能开始做；对方的作品和进度只在对方自己的空间里，你看不到。可以随时撤回。现在只有你自己的账户能登录，开放学生账号以后，分享才对别人生效。')}</p>
  {q.data?.grants?.length?<ul className="us-small">{q.data.grants.map((g:any)=><li key={g.id}>{g.recipient} · {g.purpose} · <Badge state={g.status==='active'?'ok':'paused'} label={STATUS[g.status]??g.status}/> {t('到期：{d}',{d:fmtDate(g.expiresAt,true)})}{g.status==='active'?<> <button type="button" className="pj-link" disabled={!!act.busy} onClick={()=>void revoke(g.id)}>{t('撤回授权')}</button></>:null}</li>)}</ul>:<p className="us-small pj-muted">{t('还没有分享给任何人。')}</p>}
  <Field label={t('对方的账户')} id={'us-gr-who-'+versionId}><input id={'us-gr-who-'+versionId} value={who} maxLength={200} onChange={e=>setWho(e.target.value)} placeholder={t('例如对方登录用的邮箱或账户编号')}/></Field>
  <Field label={t('用途')} id={'us-gr-why-'+versionId}><input id={'us-gr-why-'+versionId} value={purpose} maxLength={300} onChange={e=>setPurpose(e.target.value)} placeholder={t('例如：课程第 3 周练习')}/></Field>
  <label className="u-check"><input type="checkbox" checked={start} onChange={e=>setStart(e.target.checked)}/>{t('允许对方开始做（不勾选就只能打开看）')}</label>
  {shareable.length?<fieldset className="us-small"><legend>{t('一起给对方的资料（只列标为可以分享的）')}</legend>{shareable.map((m:any)=><label key={m.id} className="u-check"><input type="checkbox" checked={mats.includes(m.id)} onChange={()=>setMats(x=>x.includes(m.id)?x.filter(y=>y!==m.id):[...x,m.id])}/>{m.title}</label>)}</fieldset>:null}
  <Field label={t('到期日期')} id={'us-gr-until-'+versionId}><input type="date" id={'us-gr-until-'+versionId} value={until} min={later(0)} max={later(366)} onChange={e=>setUntil(e.target.value)}/></Field>
  <ErrorBox error={act.error}/>
  <div className="u-actions"><button type="button" className="pj-btn primary" disabled={!ok||!!act.busy} onClick={()=>void create()}>{act.busy==='grant'?t('正在保存…'):t('授权')}</button></div>
 </div>;
}
export function Versions({view,reload,space}:{view:any;reload:()=>void;space:'real'|'demo'}){
 const teachP=useProduct()==='teach';const act=useAct();const [open,setOpen]=useState<{id:string;kind:'withdraw'|'disable'}|null>(null);const [reason,setReason]=useState('');const [alt,setAlt]=useState('');
 const unified=useUnifiedWorkspace();
 const [gh,setGh]=useState<string|null>(null);const ghStatus=view.github??{configured:false,variable:'GITHUB_PUBLISH_TOKEN'};const [share,setShare]=useState<string|null>(null);const [trial,setTrial]=useState<string|null>(null);
 const versions:any[]=view.versions;
 const submit=()=>act.run('state',async()=>{if(!open)return;await u('POST',`/skill-versions/${open.id}/${open.kind}`,open.kind==='withdraw'?{reason,alternativeVersionId:alt||null}:{reason});setOpen(null);setReason('');setAlt('');reload();});
 return <Section title={t('版本')}>
  {!versions.length?<p className="pj-muted">{t('还没有发布过版本。')}</p>:null}
  <ul className="us-versions">{versions.map(v=><li key={v.id}>
   <div className="us-result-h"><b>{v.version}</b><Badge state={v.state} label={STATE_LABEL()[v.state]}/>{v.demo?<Badge state="paused" label={t('示例内容')}/>:null}<span className="pj-muted us-small"><When at={v.publishedAt}/> · {VIS_LABEL()[v.visibility]} · {t('内容指纹 {hash}',{hash:short(v.contentHash)})}</span></div>
   {v.changelog?<p className="us-small">{v.changelog}</p>:null}
   {v.releaseReview?<p className="us-small pj-muted">{t('发布变更已核对')} · <When at={v.releaseReview.at}/> · {v.releaseReview.statement}</p>:null}
   <p className="us-small pj-muted">{v.testSummary?t('测试：{pass} 条程序通过，{confirmed} 条由作者确认，{fail} 条失败',{pass:v.testSummary.pass,confirmed:v.testSummary.confirmed,fail:v.testSummary.fail}):''} · {t('{n} 个安装在用',{n:v.installs})}{v.stripped.length?' · '+t('发布时去掉了 {n} 份资料',{n:v.stripped.length}):''}</p>
   {v.withdrawn?<p className="us-small">{t('撤回原因：{reason}',{reason:v.withdrawn.reason})}{v.withdrawn.alternativeVersion?' · '+t('替代版本：{version}',{version:v.withdrawn.alternativeVersion.version}):''}</p>:null}
   {v.disabled?<p className="us-small us-bad">{t('停用原因：{reason}',{reason:v.disabled.reason})}</p>:null}
   <div className="u-actions">
    <a className="pj-btn quiet" href={'#/studio/'+view.skill.id+'/release?base='+v.id+'&target=draft'}>{t('与当前草稿比较')}</a>
    {v.state!=='disabled'?<button type="button" className="pj-btn" disabled={!!act.busy} onClick={()=>act.run('export',()=>downloadExport(v.id,`${view.skill.draft.skill_id}-${v.version}.zip`,space))}>{act.busy==='export'?t('正在导出…'):t('导出 ZIP')}</button>:null}
    {v.state==='published'?<a className="pj-btn" href={(unified?'':'/selves')+'#/learn/'+v.id}>{t('学员入口')}</a>:null}
    {v.state==='published'?<button type="button" className="pj-btn" onClick={()=>setTrial(trial===v.id?null:v.id)}>{t('以学员身份试学')}</button>:null}
    {v.state==='published'&&space==='real'?<button type="button" className="pj-btn" onClick={()=>setShare(share===v.id?null:v.id)}>{t('分享给学员')}</button>:null}
    {v.state==='published'?<button type="button" className="pj-btn" onClick={()=>{setOpen({id:v.id,kind:'withdraw'});setReason('');}}>{t('撤回')}</button>:null}
    {v.state==='published'&&space==='real'&&!v.isDemoContent?<button type="button" className="pj-btn" onClick={()=>setGh(gh===v.id?null:v.id)}>{t('发布到 GitHub')}</button>:null}
    {v.state!=='disabled'?<button type="button" className="pj-btn us-danger" onClick={()=>{setOpen({id:v.id,kind:'disable'});setReason('');}}>{t('安全停用')}</button>:null}
   </div>
   {v.hostCheck?<p className="us-small">{v.hostCheck.ok?t('导出的 ZIP 符合 Agent Skills 规范：根目录是 SKILL.md，名字 {name}，{n} 个纯文本文件。WorkBuddy 的官方文档只要求上传 .zip、里面有 SKILL.md，这两条也满足；它的大小和文件数上限文档里没有写。',{name:v.packageName,n:v.hostCheck.files}):<span className="us-bad">{t('导出的 ZIP 不符合上传规则：')}{v.hostCheck.problems.map((p:any)=>tx(p.message)).join(' ')}</span>}</p>:null}
   {v.upstream?<p className="us-small pj-muted">{t('改编自 {source} · 原许可证：{license}',{source:v.upstream.source,license:v.upstream.license??t('没有写明')})}</p>:null}
   {v.github?.length?<p className="us-small">{t('已发布到 GitHub')}：{v.github.map((g:any,i:number)=><span key={g.commit+i}>{i?'、':''}<a href={g.url} target="_blank" rel="noreferrer noopener">{g.repo}@{String(g.commit).slice(0,7)}</a> (<When at={g.at}/>)</span>)}</p>:null}
   {gh===v.id?<GithubPublish v={v} status={ghStatus} onClose={()=>setGh(null)} reload={reload}/>:null}
   {share===v.id?<SharePanel versionId={v.id}/>:null}
   {trial===v.id?<TrialPanel versionId={v.id}/>:null}
   {open&&open.id===v.id?<div className="us-panel" role="group" aria-label={open.kind==='withdraw'?t('撤回这个版本'):t('安全停用这个版本')}>
    <p className="us-small">{open.kind==='withdraw'?t('撤回后不能再新安装；已经安装的会看到原因和替代版本。历史不会删除。'):t('安全停用后，行动指导会停止执行这个版本；已安装的会看到原因。审计记录保留。')}</p>
    <Field label={t('原因（会显示给安装的人）')} id={'us-reason-'+v.id}><textarea id={'us-reason-'+v.id} rows={2} maxLength={600} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
    {open.kind==='withdraw'?<Field label={t('替代版本（可选）')} id={'us-alt-'+v.id}><select id={'us-alt-'+v.id} value={alt} onChange={e=>setAlt(e.target.value)}><option value="">{t('不指定')}</option>{versions.filter(x=>x.id!==v.id&&x.state==='published').map(x=><option key={x.id} value={x.id}>{x.version}</option>)}</select></Field>:null}
    <div className="u-actions"><button type="button" className={'pj-btn '+(open.kind==='disable'?'us-danger':'primary')} disabled={reason.trim().length<4||!!act.busy} onClick={submit}>{open.kind==='withdraw'?t('确认撤回'):t('确认停用')}</button><button type="button" className="pj-btn quiet" onClick={()=>setOpen(null)}>{t('取消')}</button></div>
   </div>:null}
  </li>)}</ul>
  <ErrorBox error={act.error}/>
  {versions.length&&teachP?<p className="pj-muted us-small">{t('发布后，在「个人行动指导」的“技能”里可以把它装给自己的分身试用；学生用自己的 AI 助手安装导出的 ZIP 或 GitHub 仓库。')}</p>:versions.length?<p className="pj-muted us-small">{t('安装在“方法库”里进行：每次安装绑定一个具体版本。')} <a href="#/library">{t('打开方法库')}</a></p>:null}
 </Section>;
}
export {short as shortHash};
