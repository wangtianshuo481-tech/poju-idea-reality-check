'use client';
// Reminders beyond the open page (2026-11-12 续十), both on the person's own devices and through no outside service:
//  - DesktopNotices (mounted once by the app): when the person has turned it on in this browser, new in-site notices
//    also appear as system notifications while any 破局AI page is open, even in the background. The browser shows them;
//    nothing is sent anywhere. Only the real space; at most three at a time; each notice once.
//  - DesktopToggle: turn it on (asks the browser's permission) or off, with what it can and cannot do.
//  - CalendarButton: save a reminder as a calendar file (.ics) to import into a phone or computer calendar.
import {PRODUCT_NAME} from '../../lib/product-brand';
import {useEffect,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useSpace,currentSpace,type UError} from './u-api';
import {ErrorBox} from './u-kit';

const KEY='poju:desktop-notices',SEEN='poju:desktop-seen';
const supported=()=>typeof window!=='undefined'&&'Notification' in window;
const read=(k:string)=>{try{return localStorage.getItem(k);}catch{return null;}};
const write=(k:string,v:string)=>{try{localStorage.setItem(k,v);}catch{}};
const seenIds=():string[]=>{try{const v=JSON.parse(read(SEEN)??'[]');return Array.isArray(v)?v.filter(x=>typeof x==='string'):[];}catch{return[];}};
const isOn=()=>read(KEY)==='on';
const RECENT_MS=6*3600_000;

/** Show new unread notices as system notifications; remember which were shown. */
export async function showNew(now=Date.now()){
 if(!supported()||!isOn()||Notification.permission!=='granted'||currentSpace()!=='real')return 0;
 let r:any;try{r=await u<any>('GET','/notices');}catch{return 0;}
 const seen=new Set(seenIds());
 const fresh=(r?.notices??[]).filter((n:any)=>!n.readAt&&!seen.has(n.id)&&now-Date.parse(n.firedAt)<RECENT_MS);
 let shown=0;
 for(const n of fresh){
  seen.add(n.id);if(shown>=3)continue;
  try{const x=new Notification(tx(n.title),{body:tx(n.body),tag:'poju-'+n.id});
   x.onclick=()=>{try{window.focus();}catch{}void u('POST',`/notices/${n.id}/open`).catch(()=>{});if(n.link)location.hash=String(n.link).replace(/^#/,'');x.close();};shown++;}catch{}
 }
 write(SEEN,JSON.stringify([...seen].slice(-300)));
 return shown;
}
export function DesktopNotices(){
 const sp=useSpace();
 useEffect(()=>{
  if(!supported()||sp!=='real')return;
  void showNew();const h=setInterval(()=>void showNew(),60_000);
  return()=>clearInterval(h);
 },[sp]);
 return null;
}
export function DesktopToggle(){
 const [on,setOn]=useState(false),[perm,setPerm]=useState<string>('default'),[ok,setOk]=useState(false),[err,setErr]=useState<UError|null>(null);
 useEffect(()=>{setOk(supported());if(supported()){setPerm(Notification.permission);setOn(isOn()&&Notification.permission==='granted');}},[]);
 const enable=async()=>{setErr(null);
  try{const p=await Notification.requestPermission();setPerm(p);if(p!=='granted')return;
   // what is already in the inbox is not shown again as a burst of notifications
   const r=await u<any>('GET','/notices');write(SEEN,JSON.stringify([...new Set([...seenIds(),...(r?.notices??[]).map((n:any)=>n.id)])].slice(-300)));
   write(KEY,'on');setOn(true);}catch(e){setErr(e as UError);}};
 const disable=()=>{write(KEY,'off');setOn(false);};
 return <div className="u-desktop">
  <p className="pj-muted">{t('系统通知由你的浏览器在这台电脑上弹出，不经过任何外部服务。{brand} 的网页开着时才会弹出（放在后台也可以）；关掉网页就收不到。',{brand:PRODUCT_NAME})}</p>
  {!ok?<p className="pj-muted">{t('这个浏览器不支持系统通知。')}</p>
   :perm==='denied'?<p className="pj-warn">{t('浏览器拒绝了通知。要开启，请在浏览器的网站设置里允许这个网址发通知。')}</p>
   :on?<p>{t('已开启：新的站内提醒会同时弹出系统通知。')} <button type="button" className="pj-btn quiet" onClick={disable}>{t('关闭系统通知')}</button></p>
   :<button type="button" className="pj-btn" onClick={()=>void enable()}>{t('在这台电脑上弹出系统通知')}</button>}
  <ErrorBox error={err}/>
 </div>;
}
export function CalendarButton({reminderId}:{reminderId:string}){
 const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null),[done,setDone]=useState<any>(null);
 const save=async()=>{setBusy(true);setErr(null);
  try{const r=await u<any>('GET',`/reminders/${reminderId}/calendar`);
   const url=URL.createObjectURL(new Blob([r.text],{type:'text/calendar;charset=utf-8'}));
   const a=document.createElement('a');a.href=url;a.download=r.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10_000);
   setDone(r);}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 return <div className="u-calendar">
  <button type="button" className="pj-btn quiet" disabled={busy} onClick={()=>void save()}>{busy?t('正在生成…'):t('加到手机或电脑日历（.ics）')}</button>
  {done&&<p className="pj-muted">{t('已保存日历文件，从 {when}（{tz}）开始。在手机或电脑的日历里打开它，就会按同样的时间提醒。日历里只写“去看今天的一步”，具体是哪一步以网站为准；提醒改了以后要重新保存一次。',{when:done.firstLocal,tz:done.timezone})}</p>}
  <ErrorBox error={err}/>
 </div>;
}
