'use client';
import {useState} from 'react';
import {t} from '../poju/poju-i18n';
import {tableGrid,gridText} from '../../lib/unified/table-grid';
import {parseTable} from '../../lib/unified/table-check';
export function TableEditor({id,label,value,onChange,rule}:{id:string;label:string;value:string;onChange:(s:string)=>void;rule:any}){
 const [raw,setRaw]=useState(false),grid=tableGrid(value),columns:string[]=rule.type==='table_format'?rule.columns.map((c:any)=>c.name):parseTable(rule.reference_csv??'')?.columns??[...(rule.key_columns??[]),rule.amount_column];
 const rows=grid.rows.length?grid.rows:[columns,columns.map(()=>'')];
 const change=(next:string[][])=>{const text=gridText(next);if(text.length<=24000)onChange(text);};
 return <fieldset className="ug-table-editor"><legend>{label}</legend><div className="u-actions"><button type="button" className="pj-btn quiet" onClick={()=>setRaw(!raw)}>{t(raw?'编辑表格':'粘贴或编辑原文')}</button></div>
 {raw||grid.problem||rows[0].length>12||rows.length>301?<><p className="pj-muted">{t('贴上整理后的整张表（第一行是列名）')}</p><textarea id={id} dir="auto" rows={10} value={value} maxLength={24000} onChange={e=>onChange(e.target.value)}/></>:
 <><div style={{overflowX:'auto',maxWidth:'100%'}}><table className="pj-table"><thead><tr><th scope="col">{t('行号')}</th>{rows[0].map((c,j)=><th key={j} scope="col"><input aria-label={t('列名')+' '+(j+1)} dir="auto" value={c} onChange={e=>change(rows.map((r,i)=>i?r:r.map((v,k)=>k===j?e.target.value:v)))}/></th>)}</tr></thead><tbody>{rows.slice(1).map((row,i)=><tr key={i}><th scope="row">{grid.lines[i+1]??i+2}</th>{row.map((cell,j)=><td key={j}><input id={i===0&&j===0?id:undefined} dir="auto" aria-label={t('第 {n} 行',{n:grid.lines[i+1]??i+2})+' · '+rows[0][j]} value={cell} onChange={e=>change(rows.map((r,k)=>k===i+1?r.map((v,n)=>n===j?e.target.value:v):r))}/></td>)}<td><button type="button" className="pj-btn quiet" disabled={row.some(Boolean)} onClick={()=>change(rows.filter((_,k)=>k!==i+1))}>{t('删除空行')}</button></td></tr>)}</tbody></table></div><button type="button" className="pj-btn quiet" disabled={rows.length>=301} onClick={()=>change([...rows,rows[0].map(()=>'')])}>{t('添加一行')}</button></>}
 </fieldset>;
}
