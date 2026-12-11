'use client';
import {useRef,useState} from 'react';
import {t,fmtNum} from '../poju/poju-i18n';
import {u,useU,type UError} from './u-api';
import {useShelfWrite} from './u-shelf-write';
import {ErrorBox,Loading,When} from './u-kit';
import type {RosterScope} from '../../lib/unified/ref-coverage';
import {parseRosterText,publicRosterUrl,rosterInputSchema,rosterInputFromScope,rosterTemplate,type RosterInput,type CurationPreview,type CurationBatch} from '../../lib/unified/roster-curation';
import './u-roster-curation.css';

const statusLabel={add:'新增记录',link:'关联原记录',skip:'本次暂缓',resolve:'需要核对'} as const;
const reasonLabel={new:'未发现重复，可新增。',profile:'姓名和独立档案地址与原记录一致。',chosen:'已选择关联原记录。',skipped:'本次暂缓，保留为未补项。',ambiguous:'可能是已有记录，请核对后选择关联。',duplicate:'名单中有重复身份，请合并名单或暂缓重复行。',role:'导师名单需要原页所列职称。',collision:'这个编号已存在历史记录，需要人工核对。',evidence:'同名新增需要不同的独立档案地址和至少十字的区别依据。'} as const;
function saveFile(name:string,body:string,type='text/csv;charset=utf-8'){const url=URL.createObjectURL(new Blob([body],{type})),link=document.createElement('a');link.href=url;link.download=name;link.click();URL.revokeObjectURL(url);}
export function RosterPreview({report,disabled,onRow}:{report:CurationPreview;disabled:boolean;onRow:(key:string,next:Partial<RosterInput['rows'][number]>)=>void}){
 const [filter,setFilter]=useState('all');const visible=report.lines.filter(line=>filter==='all'||line.status===filter);
 return <section className="uro-preview" aria-labelledby="roster-preview-heading"><h2 id="roster-preview-heading">{t('名单入库预览')}</h2>
  <p lang="ja">{report.school.name} · {report.input.unit}</p><p className="pj-muted">{t('新增 {added}，关联 {linked}，暂缓 {skipped}，待核 {pending}。',{added:fmtNum(report.counts.add),linked:fmtNum(report.counts.link),skipped:fmtNum(report.counts.skip),pending:fmtNum(report.counts.resolve)})}</p>
  <p>{report.counts.missing===null?t('该范围总数未知，不计算完整率。'):t('该范围已关联 {a} / {b}，仍有 {n} 项未补。',{a:fmtNum(report.counts.available),b:fmtNum(report.input.expected!),n:fmtNum(report.counts.missing)})}</p>
  {report.priorScope?<p className="uro-notice">{t('已有同范围名单，新批次只更新范围核对结果；原记录和原任务不改写。')}</p>:null}
  <label className="uro-filter">{t('筛选名单状态')}<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">{t('全部')}</option>{Object.entries(statusLabel).map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}</select></label>
  <ol className="uro-rows">{visible.map(line=>{const row=report.input.rows.find(item=>item.key===line.key)!;return <li key={line.key} className={'uro-row '+line.status}>
   <div className="uro-row-heading"><strong lang="ja">{line.name}</strong><span>{t(statusLabel[line.status])}</span></div>
   <p className="pj-muted" lang="ja">{row.role} · {row.unit||report.input.unit}</p><p>{t(reasonLabel[line.reason])}</p>
   {row.url?<a href={row.url} target="_blank" rel="noopener noreferrer">{t('查看名单中的档案')}</a>:null}
   {line.refId&&line.status==='link'?<p><a href={`#/japan/ref/${report.input.kind==='faculty'?'jp_faculty':'jp_lab'}/${encodeURIComponent(line.refId)}`}>{t('查看原记录')}</a></p>:null}
   <label>{t('本行处理')}<select value={row.decision==='link'?'link:'+row.refId:row.decision} disabled={disabled} onChange={e=>{const value=e.target.value;onRow(row.key,value.startsWith('link:')?{decision:'link',refId:value.slice(5)}:{decision:value as 'auto'|'add'|'skip',refId:''});}}>
    <option value="auto">{t('自动查重')}</option>{line.candidates.map(item=><option key={item.id} value={'link:'+item.id}>{t('关联：{name} · {unit}',{name:item.name,unit:item.unit})}</option>)}
    <option value="add">{t('核实为不同身份后新增')}</option><option value="skip">{t('本次暂缓')}</option>
   </select></label>
   {row.decision==='add'&&line.candidates.length?<label>{t('同名区别依据')}<textarea rows={2} maxLength={500} disabled={disabled} value={row.reason} onChange={e=>onRow(row.key,{reason:e.target.value})}/></label>:null}
   {line.candidates.length?<details><summary>{t('查看可能重复的记录')}</summary><ul>{line.candidates.map(item=><li key={item.id}><a href={`#/japan/ref/${report.input.kind==='faculty'?'jp_faculty':'jp_lab'}/${encodeURIComponent(item.id)}`} lang="ja">{item.name} · {item.role} · {item.unit}</a></li>)}</ul></details>:null}
  </li>;})}</ol>
  {report.absent.length?<details className="uro-notice"><summary>{t('库内同范围另有 {n} 项，本次不会删除。',{n:fmtNum(report.absent.length)})}</summary><ul>{report.absent.map(item=><li key={item.id} lang="ja">{item.name} · {item.unit}</li>)}</ul></details>:null}
 </section>;
}
function BatchList({batches,busy,onLoad,onWithdraw}:{batches:CurationBatch[];busy:boolean;onLoad:(id:string)=>void;onWithdraw:(id:string)=>void}){
 const [confirm,setConfirm]=useState<string|null>(null);
 return <section className="uro-history"><h2>{t('官方名单入库记录')}</h2>{!batches.length?<p className="pj-muted">{t('还没有手动入库记录。')}</p>:<ul>{batches.map(batch=><li key={batch.id}>
  <strong lang="ja">{batch.schoolName} · {batch.unit}</strong><p>{t('新增 {added}，关联 {linked}，暂缓 {skipped}。',{added:fmtNum(batch.added),linked:fmtNum(batch.linked),skipped:fmtNum(batch.skipped)})} · <When at={batch.at}/> · {t(batch.state==='finished'?'已入库':'已撤回')}</p>
  <div className="u-actions"><button type="button" className="pj-btn" disabled={busy} onClick={()=>onLoad(batch.id)}>{t('载入这份名单继续核对')}</button><a className="pj-btn" download href={`/api/v2/ref/rosters/batches/${batch.id}/export`}>{t('下载本批逐项记录')}</a>
   {batch.state==='finished'?<button type="button" className="pj-btn quiet" disabled={busy} onClick={()=>setConfirm(confirm===batch.id?null:batch.id)}>{t('撤回本批新增')}</button>:null}</div>
  {confirm===batch.id?<div className="uro-notice"><p>{t('只撤回本批新增记录。已有任务保留原引用；后续修订或其他名单已引用时会拒绝撤回。')}</p><button type="button" className="pj-btn" disabled={busy} onClick={()=>{setConfirm(null);onWithdraw(batch.id);}}>{t('确认撤回本批')}</button></div>:null}
 </li>)}</ul>}</section>;
}
const initial=():RosterInput=>({schoolCode:'',unit:'',kind:'faculty',source:{title:'',url:'',checkedOn:new Date().toISOString().slice(0,10)},expected:null,rows:[]});
export function RosterCuration(){
 const {data:loaded,error:loadError,reload}=useU<{scopes:RosterScope[];batches:CurationBatch[]}>('/ref/rosters');
 const data=loadError?null:loaded;
 const [draft,setDraft]=useState<RosterInput>(initial),[csv,setCsv]=useState(''),[report,setReport]=useState<CurationPreview|null>(null),[stale,setStale]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null),[fileError,setFileError]=useState(false),[confirmed,setConfirmed]=useState(false),[statement,setStatement]=useState(''),[done,setDone]=useState<CurationBatch|null>(null),[schoolSearch,setSchoolSearch]=useState(''),[search,setSearch]=useState('');
 const write=useShelfWrite('roster-curation'),lock=useRef(false),fileRequest=useRef(0);
 const schools=useU<any>(search?'/ref/coverage?limit=8&q='+encodeURIComponent(search):null),frozen=busy||write.busy||write.uncertain;
 const pending=write.uncertain?write.pendingRequest:null;
 const change=(next:Partial<RosterInput>)=>{setDraft(value=>({...value,...next}));setStale(true);setConfirmed(false);setDone(null);};
 const replace=(value:RosterInput)=>{fileRequest.current++;setDraft(value);setCsv('');setReport(null);setStale(false);setConfirmed(false);setDone(null);setFileError(false);setStatement('');};
 const check=async()=>{if(lock.current||frozen)return;lock.current=true;setBusy(true);setError(null);setReport(null);setConfirmed(false);try{const result=await u('POST','/ref/rosters/preview',draft);setReport(result);setStale(false);}catch(e){setError(e as UError);}finally{setBusy(false);lock.current=false;}};
 const act=async(withdraw?:string)=>{const result=await write.run(pending?undefined:withdraw?{method:'POST',path:`/ref/rosters/batches/${withdraw}/withdraw`,body:{confirm:true}}:
  {method:'POST',path:'/ref/rosters/publish',body:{input:report!.input,previewHash:report!.hash,confirm:true,statement}});if(result!==undefined){setDone(result.batch);setReport(null);setConfirmed(false);setStale(true);await reload();}};
 const loadBatch=async(id:string)=>{if(frozen||lock.current)return;lock.current=true;setBusy(true);setError(null);try{const result=await u('GET','/ref/rosters/batches/'+id);replace(result.input);}catch(e){setError(e as UError);}finally{setBusy(false);lock.current=false;}};
 const clearBadFile=()=>{setFileError(true);change({rows:[]});setReport(null);};
 const parseCsv=(text:string)=>{try{const rows=rosterInputSchema.shape.rows.parse(parseRosterText(text));change({rows});setReport(null);setFileError(false);}catch{clearBadFile();}};
 const readFile=async(file:File|undefined)=>{if(!file||frozen)return;const request=++fileRequest.current;if(file.size>512000){clearBadFile();return;}setBusy(true);try{const text=await file.text();if(request!==fileRequest.current)return;setCsv(text);parseCsv(text);}catch{if(request===fileRequest.current)clearBadFile();}finally{if(request===fileRequest.current)setBusy(false);}};
 return <main className="pj-page us-page uro-page"><nav aria-label={t('目录导航')}><a href="#/library">{t('Skill 库')}</a> / <a href="#/library/coverage">{t('全国目录覆盖')}</a></nav>
  <header className="uro-heading"><h1>{t('补全官方名录')}</h1><p>{t('从校方名单查缺、查重、关联原记录，再把已核实的新增项收入资料库。')}</p></header>
  <p className="uro-notice">{t('名单证明姓名、职称和所属；不证明招生接收、指导资格、教学方法或机构授权。')}</p>
  <ErrorBox error={loadError} onRetry={reload}/>{!data&&!loadError?<Loading/>:null}
  {pending?<section className="uro-notice"><p>{t('上次入库或撤回结果尚未确认。按原始内容确认后，再继续编辑。')}</p><button type="button" className="pj-btn" disabled={write.busy} onClick={()=>void act()}>{t('确认上次目录操作结果')}</button></section>:null}
  {data?<><section className="uro-form"><h2>{t('选择名单来源')}</h2><label>{t('载入已核对的官方名单')}<select value="" disabled={frozen} onChange={e=>{const scope=data.scopes.find(item=>item.id===e.target.value);if(scope)replace(rosterInputFromScope(scope));}}><option value="">{t('选择学校与名单范围')}</option>{data.scopes.map(scope=><option key={scope.id} value={scope.id}>{scope.schoolName} · {scope.unit} · {scope.entries.length}</option>)}</select></label>
   <form className="uro-search" onSubmit={e=>{e.preventDefault();setSearch(schoolSearch.trim());}}><label>{t('查找院校')}<input type="search" value={schoolSearch} maxLength={100} disabled={frozen} onChange={e=>setSchoolSearch(e.target.value)}/></label><button className="pj-btn" disabled={frozen}>{t('查找')}</button></form><ErrorBox error={schools.error}/>{schools.data?.rows?.length?<ul className="uro-school-results">{schools.data.rows.map((school:any)=><li key={school.code}><button type="button" disabled={frozen} onClick={()=>{change({schoolCode:school.code});setSearch('');}}><span lang="ja">{school.name}</span> <code>{school.code}</code></button></li>)}</ul>:schools.data?<p>{t('没有找到')}</p>:null}
   <div className="uro-fields"><label>{t('学校代码')}<input value={draft.schoolCode} maxLength={13} disabled={frozen} onChange={e=>change({schoolCode:e.target.value})}/></label><label>{t('名单类型')}<select disabled={frozen} value={draft.kind} onChange={e=>change({kind:e.target.value as RosterInput['kind']})}><option value="faculty">{t('导师名单')}</option><option value="lab">{t('研究室名单')}</option></select></label>
    <label className="wide">{t('本次名单范围')}<input value={draft.unit} maxLength={240} disabled={frozen} onChange={e=>change({unit:e.target.value})}/></label>
    <label>{t('官方名单标题')}<input value={draft.source.title} maxLength={240} disabled={frozen} onChange={e=>change({source:{...draft.source,title:e.target.value}})}/></label><label>{t('官方名单地址')}<input type="url" value={draft.source.url} maxLength={1500} disabled={frozen} onChange={e=>change({source:{...draft.source,url:e.target.value}})}/></label>
    <label>{t('核对日期')}<input type="date" value={draft.source.checkedOn} disabled={frozen} onChange={e=>change({source:{...draft.source,checkedOn:e.target.value}})}/></label><label>{t('该范围总数（未知留空）')}<input type="number" min={1} max={100000} value={draft.expected??''} disabled={frozen} onChange={e=>change({expected:e.target.value===''?null:Number(e.target.value)})}/></label>
   </div>{publicRosterUrl(draft.source.url)?<p><a href={draft.source.url} target="_blank" rel="noopener noreferrer">{t('打开官方名单逐项核对')}</a></p>:null}
  </section>
  <section className="uro-form"><h2>{t('导入名单')}</h2><p className="pj-muted">{t('支持 CSV 或制表符表格，每批最多300行、512KB。列名为 name、role、unit、url；导师需要职称。')}</p>
   <div className="u-actions"><button type="button" className="pj-btn" onClick={()=>saveFile('poju-roster-template.csv',rosterTemplate)}>{t('下载名单模板')}</button><label className="pj-btn uro-file">{t('选择名单文件')}<input type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" disabled={frozen} onChange={e=>{void readFile(e.target.files?.[0]);e.target.value='';}}/></label></div>
   <label>{t('粘贴名单表格')}<textarea rows={5} value={csv} maxLength={512000} disabled={frozen} placeholder={rosterTemplate} onChange={e=>{setCsv(e.target.value);fileRequest.current++;setFileError(false);}}/></label><button type="button" className="pj-btn" disabled={frozen||!csv.trim()} onClick={()=>{fileRequest.current++;parseCsv(csv);}}>{t('读取粘贴的名单')}</button>
   {fileError?<p role="alert" className="uro-error">{t('名单文件无法读取，请使用模板列名并检查行数、引号和文件大小。')}</p>:null}<p role="status">{t('当前名单 {n} 行。',{n:fmtNum(draft.rows.length)})}</p>
   <button type="button" className="pj-btn primary" disabled={frozen||!rosterInputSchema.safeParse(draft).success} onClick={()=>void check()}>{t('预览查重与缺项')}</button><ErrorBox error={error}/>
  </section>
  {report?<><RosterPreview report={{...report,input:draft}} disabled={frozen} onRow={(key,next)=>change({rows:draft.rows.map(row=>row.key===key?{...row,...next}:row)})}/>
   {stale?<p className="uro-notice" role="status">{t('名单或处理方式已修改，请重新预览。')}</p>:<section className="uro-confirm"><label className="u-check"><input type="checkbox" checked={confirmed} disabled={frozen} onChange={e=>setConfirmed(e.target.checked)}/>{t('我已打开官方原页逐项核对姓名、职称、所属和范围，并确认同名关联。')}</label><label>{t('本批核对说明')}<textarea value={statement} rows={2} maxLength={1000} disabled={frozen} onChange={e=>setStatement(e.target.value)}/></label><button type="button" className="pj-btn primary" disabled={frozen||!confirmed||statement.trim().length<10||report.counts.resolve>0||!!report.existingBatch} onClick={()=>void act()}>{t('确认入库这份名单')}</button></section>}
  </>:null}<BatchList batches={data.batches} busy={frozen} onLoad={id=>void loadBatch(id)} onWithdraw={id=>void act(id)}/>
  <details className="uro-sources"><summary>{t('官方研究者平台与名单来源')}</summary><p>{t('先查学校官网的院系名单，再用研究者档案交叉核对。第三方平台的数量不作为全校完整率分母。')}</p><ul><li><a href="https://researchmap.jp/public/other-document/application" target="_blank" rel="noopener noreferrer">researchmap</a> · {t('API需要按官方要求申请；本功能不自动调用。')}</li><li><a href="https://jglobal.jst.go.jp/" target="_blank" rel="noopener noreferrer">J-GLOBAL</a></li><li><a href="https://nrid.nii.ac.jp/" target="_blank" rel="noopener noreferrer">KAKEN</a></li></ul></details>
  </>:null}<ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?()=>{setReport(null);setConfirmed(false);void reload();}:undefined}/>
  {done?<section role="status" className="uro-done"><h2>{t(done.state==='finished'?'名单已入库':'名单已撤回')}</h2><p lang="ja">{done.schoolName} · {done.unit}</p><p>{t('新增 {added}，关联 {linked}，暂缓 {skipped}。',{added:fmtNum(done.added),linked:fmtNum(done.linked),skipped:fmtNum(done.skipped)})}</p><a className="pj-btn" href={'#/library/coverage/'+done.schoolCode}>{t('查看这所学校的覆盖情况')}</a></section>:null}
 </main>;
}
