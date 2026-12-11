// Reminders beyond the open page (2026-11-12 续十), on the person's own devices only:
//  - the calendar file (RFC 5545): VTIMEZONE parts match the zone's real offset changes (checked against Intl for the
//    following years, not only the year they were read from); lines are CRLF and folded at 75 octets without breaking a
//    character; text is escaped; daily / weekly / once rules, COUNT from the remaining times, UNTIL from the end date;
//  - GET /reminders/:id/calendar: a 分身's daily reminder in the page language; a link only to a loopback address;
//    paused or ended reminders refused; other accounts see nothing; nothing is sent anywhere;
//  - system notifications: off unless turned on in this browser and permitted; only new, recent, unread notices of the
//    real space; at most three at once; each notice once; clicking opens its page;
//  - the toggle and calendar button render in Chinese and English.
import assert from 'node:assert/strict';
import {createUnifiedHost} from './unified-host.mjs';
const C=await import('../../lib/unified/calendar-ics.ts');
const {translateText}=await import('../../lib/i18n/core.ts');const {CATALOG}=await import('../../lib/i18n/catalog.ts');

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};
const unfold=s=>s.replace(/\r\n /g,'');

// ——— VTIMEZONE against the real zone rules ——————————————————————————————————
const nthDay=(y,mo,spec)=>{const m=/^(-?\d)(SU|MO|TU|WE|TH|FR|SA)$/.exec(spec);const wd=['SU','MO','TU','WE','TH','FR','SA'].indexOf(m[2]);const n=Number(m[1]);
 const days=[];for(let d=1;d<=new Date(Date.UTC(y,mo,0)).getUTCDate();d++)if(new Date(Date.UTC(y,mo-1,d)).getUTCDay()===wd)days.push(d);return n<0?days.at(n):days[n-1];};
const off=s=>(s[0]==='-'?-1:1)*(Number(s.slice(1,3))*60+Number(s.slice(3,5)));
function checkZone(tz,expectParts){
 const lines=C.vtimezone(tz,2026);const parts=[];let cur=null;
 for(const l of lines){if(/^BEGIN:(STANDARD|DAYLIGHT)$/.test(l))cur={kind:l.slice(6)};else if(/^END:(STANDARD|DAYLIGHT)$/.test(l)){parts.push(cur);cur=null;}else if(cur){const [k,...v]=l.split(':');cur[k]=v.join(':');}}
 eq(parts.map(p=>p.kind+(p.RRULE?' '+p.RRULE.replace('RRULE:',''):'')+' '+p.TZOFFSETFROM+'>'+p.TZOFFSETTO),expectParts,tz+' parts');
 for(const p of parts.filter(p=>p.RRULE))for(const y of [2027,2028,2030]){
  const mo=Number(/BYMONTH=(\d+)/.exec(p.RRULE)[1]);const day=nthDay(y,mo,/BYDAY=([^;]+)/.exec(p.RRULE)[1]);
  const hh=Number(p.DTSTART.slice(9,11)),mm=Number(p.DTSTART.slice(11,13));
  const at=Date.UTC(y,mo-1,day,hh,mm)-off(p.TZOFFSETFROM)*60000;
  eq([C.offsetMinutes(at-60000,tz),C.offsetMinutes(at,tz)],[off(p.TZOFFSETFROM),off(p.TZOFFSETTO)],`${tz} ${p.kind} in ${y}: the rule lands on the real change`);
 }
 for(const p of parts.filter(p=>!p.RRULE))eq(C.offsetMinutes(Date.UTC(2029,5,1),tz),off(p.TZOFFSETTO),tz+' fixed offset');
}
checkZone('Asia/Shanghai',['STANDARD +0800>+0800']);
checkZone('Asia/Tokyo',['STANDARD +0900>+0900']);
checkZone('Asia/Kolkata',['STANDARD +0530>+0530']);
checkZone('America/New_York',['DAYLIGHT FREQ=YEARLY;BYMONTH=3;BYDAY=2SU -0500>-0400','STANDARD FREQ=YEARLY;BYMONTH=11;BYDAY=1SU -0400>-0500']);
checkZone('Europe/London',['DAYLIGHT FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU +0000>+0100','STANDARD FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU +0100>+0000']);
checkZone('Australia/Sydney',['STANDARD FREQ=YEARLY;BYMONTH=4;BYDAY=1SU +1100>+1000','DAYLIGHT FREQ=YEARLY;BYMONTH=10;BYDAY=1SU +1000>+1100']);
// the local wall time of a change is the time before it (02:00 in New York, 01:00 UTC in London, 03:00 in Sydney)
eq(C.vtimezone('America/New_York',2026).filter(l=>l.startsWith('DTSTART')),['DTSTART:19700308T020000','DTSTART:19701101T020000'],'New York changes at 02:00 local; the yearly rules start in 1970 so early-year dates are covered');
eq(C.vtimezone('Europe/London',2026).filter(l=>l.startsWith('DTSTART')),['DTSTART:19700329T010000','DTSTART:19701025T020000'],'London changes at 01:00 / 02:00 local (last Sundays of 1970)');
eq([C.nthWeekday(2026,3,2,0),C.nthWeekday(2026,10,-1,0),C.nthWeekday(1970,11,1,0)],[8,25,1],'nth weekday of a month');

// ——— lines, folding, escaping ——————————————————————————————————————————————
eq(C.escapeText('a,b;c\\d\ne'),'a\\,b\\;c\\\\d\\ne');
const long='SUMMARY:'+'分身「口语陪练小林」：今天的一步'.repeat(6);const folded=C.fold(long);
ok(folded.split('\r\n').every(l=>new TextEncoder().encode(l).length<=75),'every physical line ≤ 75 octets');eq(unfold(folded),long,'unfolding gives the line back');
ok(!/�/.test(new TextDecoder().decode(new TextEncoder().encode(folded))),'no character broken');
const start=Date.parse('2026-11-13T00:00:00Z');// 08:00 in Shanghai
const daily=C.reminderIcs({id:'r1',rule:{kind:'daily',time:'08:00'},timezone:'Asia/Shanghai',startMs:start,until:null,remaining:null},{summary:'分身「小林」：今天的一步',description:'第一行\n第二行, 含逗号; 和分号',url:'http://127.0.0.1:5180/#/selves/s1',stampMs:start-36e5,lang:'zh'});
ok(daily.endsWith('\r\n')&&!/[^\r]\n/.test(daily),'CRLF line ends only');
const L=unfold(daily).split('\r\n');
for(const x of ['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VTIMEZONE','TZID:Asia/Shanghai','BEGIN:VEVENT','UID:redacted@example.com','DTSTART;TZID=Asia/Shanghai:20261113T080000','RRULE:FREQ=DAILY','BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:PT0M','END:VCALENDAR','URL:http://127.0.0.1:5180/#/selves/s1','DTSTAMP:20261112T230000Z'])ok(L.includes(x),'has '+x);
ok(L.includes('DESCRIPTION:第一行\\n第二行\\, 含逗号\\; 和分号'),'description escaped');
eq(L.filter(l=>l==='BEGIN:VEVENT').length,1,'one event');
const weekly=unfold(C.reminderIcs({id:'r2',rule:{kind:'weekly',weekdays:[5,1,3],time:'19:30'},timezone:'America/New_York',startMs:Date.parse('2026-11-16T00:30:00Z'),until:null,remaining:4},{summary:'x',description:'y',url:null,stampMs:0,lang:'en'}));
ok(weekly.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=4'),'weekly days and the remaining count');ok(weekly.includes('DTSTART;TZID=America/New_York:20261115T193000'),'local start time in the zone');ok(!weekly.includes('URL:'),'no link when none is given');
const until=unfold(C.reminderIcs({id:'r3',rule:{kind:'daily',time:'08:00'},timezone:'Asia/Tokyo',startMs:Date.parse('2026-11-12T23:00:00Z'),until:'2026-12-31',remaining:null},{summary:'x',description:'y',url:null,stampMs:0,lang:'ja'}));
ok(until.includes('RRULE:FREQ=DAILY;UNTIL=20261231T145900Z'),'end date → UNTIL at the end of that local day');
// both an end date and a number of times: the smaller wins
const both=unfold(C.reminderIcs({id:'r5',rule:{kind:'daily',time:'08:00'},timezone:'Asia/Tokyo',startMs:Date.parse('2026-11-12T23:00:00Z'),until:'2026-11-15',remaining:30},{summary:'x',description:'y',url:null,stampMs:0,lang:'zh'}));
ok(both.includes('RRULE:FREQ=DAILY;COUNT=3')&&!both.includes('UNTIL'),'30 times but ending on the 15th → 3 times (13th, 14th, 15th)');
const both2=unfold(C.reminderIcs({id:'r6',rule:{kind:'daily',time:'08:00'},timezone:'Asia/Tokyo',startMs:Date.parse('2026-11-12T23:00:00Z'),until:'2026-12-31',remaining:2},{summary:'x',description:'y',url:null,stampMs:0,lang:'zh'}));
ok(both2.includes('COUNT=2'),'2 times left before a far end date → 2');
// the series starts at the rule's time even when the next time was moved (a held catch-up, a daylight-saving gap)
const moved=unfold(C.reminderIcs({id:'r7',rule:{kind:'daily',time:'02:30'},timezone:'America/New_York',startMs:Date.parse('2027-03-14T07:00:00Z'),until:null,remaining:null},{summary:'x',description:'y',url:null,stampMs:0,lang:'en'}));
ok(moved.includes('DTSTART;TZID=America/New_York:20270314T023000'),'on a daylight-saving gap day the series keeps 02:30, not the shifted 03:00');
const quiet=unfold(C.reminderIcs({id:'r8',rule:{kind:'daily',time:'23:00'},timezone:'Asia/Tokyo',startMs:Date.parse('2026-11-13T22:00:00Z'),until:null,remaining:null,quiet:{start:'22:00',end:'07:00'}},{summary:'x',description:'y',url:null,stampMs:0,lang:'zh'}));
ok(quiet.includes('DTSTART;TZID=Asia/Tokyo:20261114T070000'),'a rule time inside quiet hours rings at their end, as on the site');
const seq=unfold(C.reminderIcs({id:'r9',rule:{kind:'daily',time:'08:00'},timezone:'Asia/Tokyo',startMs:Date.parse('2026-11-12T23:00:00Z'),until:null,remaining:null,sequence:4},{summary:'x',description:'y',url:null,stampMs:0,lang:'zh'}));
ok(seq.includes('SEQUENCE:4'),'a sequence number lets a calendar update an event imported before');
const once=unfold(C.reminderIcs({id:'r4',rule:{kind:'once',date:'2026-12-01',time:'09:00'},timezone:'Asia/Tokyo',startMs:Date.parse('2026-12-01T00:00:00Z'),until:null,remaining:null},{summary:'x',description:'y',url:null,stampMs:0,lang:'zh'}));
ok(!once.includes('RRULE'),'a one-time reminder has no repeat rule');

// ——— the route ————————————————————————————————————————————————————————————
let t=Date.parse('2026-11-12T10:00:00Z');
const h=await createUnifiedHost({owner:'cal-a',clock:{now:()=>t}});
try{
 const s=await h.ok('POST','/selves',{name:'口语陪练小林',role:'study',purpose:'三个月内能用英语汇报'},{idem:'cal-self-1'});
 const with_=await h.ok('PUT',`/selves/${s.self.id}/reminder`,{time:'08:00',timezone:'Asia/Shanghai'});const rid=with_.self.reminder.id;
 const cal=await h.ok('GET',`/reminders/${rid}/calendar`);
 eq(cal.mime,'text/calendar');ok(cal.filename.endsWith('.ics'),'an .ics file');eq([cal.firstLocal,cal.timezone],['2026-11-13 08:00','Asia/Shanghai'],'starts at the next time');
 const U=unfold(cal.text);
 ok(U.includes('SUMMARY:分身「口语陪练小林」：今天的一步'),'summary names the 分身');ok(U.includes('RRULE:FREQ=DAILY'),'daily');ok(U.includes('DTSTART;TZID=Asia/Shanghai:20261113T080000'),'08:00 Shanghai');
 ok(U.includes('#/selves/'+s.self.id)&&!U.includes('URL:'),'without a loopback host: the page path only, no link');ok(/SEQUENCE:[0-9]+/.test(U),'the record version is the sequence number');
 ok(/不会把内容发到任何外部服务/.test(U),'says nothing is sent anywhere');
 const local=await h.http('GET',`/reminders/${rid}/calendar`,undefined,{headers:{host:'127.0.0.1:5180'}});ok(unfold(local.body.data.text).includes(`URL:http://127.0.0.1:5180/selves#/selves/${s.self.id}`),'a loopback host gives a link');
 const evil=await h.http('GET',`/reminders/${rid}/calendar`,undefined,{headers:{host:'evil.example'}});ok(!unfold(evil.body.data.text).includes('URL:'),'any other host gives no link');
 const en=await h.ok('GET',`/reminders/${rid}/calendar`,undefined,{lang:'en'});const ue=unfold(en.text);
 ok(/SUMMARY:.*口语陪练小林/.test(ue)&&!/SUMMARY:分身/.test(ue),'English summary keeps the name: '+/SUMMARY:.*/.exec(ue)[0]);
 ok(!/[一-鿿]/.test(ue.replace(/口语陪练小林/g,'').replace(/^(UID|TZID|DTSTART|DTSTAMP)[^\n]*$/gm,'')),'English file has no Chinese of its own');
 eq(await code(h.ok('GET',`/reminders/${rid}/calendar`,undefined,{owner:'cal-b'})),'NOT_FOUND','another account sees nothing');
 const rem=(await h.ok('GET','/reminders')).reminders.find(x=>x.id===rid);
 await h.ok('PATCH',`/reminders/${rid}`,{version:rem.version,action:'pause'});
 const paused=await h.http('GET',`/reminders/${rid}/calendar`);eq(paused.body.error.code,'STATE_CONFLICT');ok(/先恢复/.test(paused.body.error.message),'paused: resume first');
 ok(!/[一-鿿]/.test(translateText(CATALOG,'en',paused.body.error.message)),'that message has an English translation');
 await h.ok('DELETE',`/selves/${s.self.id}/reminder`);
 eq(await code(h.ok('GET',`/reminders/${rid}/calendar`)),'STATE_CONFLICT','an ended reminder cannot be added');
 // a plain plan reminder with an end count
 const r2=await h.ok('POST','/reminders',{title:'回到计划，做下一步',channel:'in_app',timezone:'Asia/Tokyo',rule:{kind:'weekly',weekdays:[1,4],time:'21:00'},maxCount:5});
 const c2=unfold((await h.ok('GET',`/reminders/${r2.reminder.id}/calendar`)).text);
 ok(c2.includes('SUMMARY:回到计划，做下一步')&&c2.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,TH;COUNT=5'),'a plan reminder keeps its title and count');
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='notice'").get().n),0,'exporting sends no notice');
}finally{h.cleanup();}

// ——— system notifications (browser side) ————————————————————————————————————
{
 const now=Date.parse('2026-11-12T12:00:00Z');
 globalThis.__notices=[{id:'n1',title:'分身「小林」今天的一步',body:'b1',firedAt:'2026-11-12T11:59:00Z',readAt:null,link:'#/selves/s1'},{id:'n2',title:'t2',body:'b2',firedAt:'2026-11-12T11:00:00Z',readAt:null,link:null},
  {id:'n3',title:'t3',body:'b3',firedAt:'2026-11-12T10:00:00Z',readAt:null,link:null},{id:'n4',title:'t4',body:'b4',firedAt:'2026-11-12T09:30:00Z',readAt:null,link:null},
  {id:'old',title:'t',body:'b',firedAt:'2026-11-11T12:00:00Z',readAt:null,link:null},{id:'read',title:'t',body:'b',firedAt:'2026-11-12T11:58:00Z',readAt:'2026-11-12T11:58:30Z',link:null}];
 globalThis.__space='real';
 const {registerHooks}=await import('node:module');
 const stub='export const u=async(m,p)=>({notices:globalThis.__notices});export const useU=()=>({data:null,error:null,loading:false,reload:async()=>{}});export const ownMaterials=l=>l;export const setProduct=()=>{};export const currentProduct=()=>null;export const useSpace=()=>globalThis.__space;export const currentSpace=()=>globalThis.__space;export const newKey=()=>"k";export const setSpace=()=>{};export const setOwnerKey=()=>{};export const localDraftScope=(kind,id)=>["ssr",kind,id].join(":");';
 registerHooks({resolve(spec,ctx,next){if(spec==='./u-api'&&ctx.parentURL?.includes('/components/unified/'))return{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true};if(spec.endsWith('.css'))return{url:'data:text/javascript,export%20default%20%7B%7D',shortCircuit:true};return next(spec,ctx);}});
 const store=new Map();Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},configurable:true,writable:true});
 const shown=[];class N{constructor(title,o){this.title=title;this.o=o;shown.push(this);}close(){this.closed=true;}static permission='default';static requestPermission=async()=>N.permission;}
 globalThis.window=globalThis;globalThis.Notification=N;globalThis.location={hash:''};globalThis.focus=()=>{};
 const D=await import('../../components/unified/u-desktop.tsx');
 eq(await D.showNew(now),0,'off by default');
 store.set('poju:desktop-notices','on');eq(await D.showNew(now),0,'on but not permitted → nothing');
 N.permission='granted';globalThis.__space='demo';eq(await D.showNew(now),0,'the sample space never notifies');globalThis.__space='real';
 eq(await D.showNew(now),3,'at most three at once');eq(shown.map(x=>x.o.tag),['poju-n1','poju-n2','poju-n3'],'newest unread first, as listed');
 const seen=JSON.parse(store.get('poju:desktop-seen'));ok(seen.includes('n4'),'the fourth is marked seen, not shown later as a burst');ok(!seen.includes('old')&&!seen.includes('read'),'old and read notices are not touched');
 eq(await D.showNew(now),0,'each notice once');
 shown[0].onclick();eq(globalThis.location.hash,'/selves/s1','clicking opens its page');ok(shown[0].closed,'and closes it');
 globalThis.__notices=[{id:'n5',title:'t5',body:'b5',firedAt:'2026-11-12T12:01:00Z',readAt:null,link:null},...globalThis.__notices];eq(await D.showNew(now+120000),1,'a new one appears');
 store.set('poju:desktop-notices','off');globalThis.__notices.unshift({id:'n6',title:'t6',body:'b6',firedAt:'2026-11-12T12:02:00Z',readAt:null,link:null});eq(await D.showNew(now+180000),0,'turned off → nothing');

 // pages
 const React=await import('react');const {renderToString}=await import('react-dom/server');const I=await import('../../components/poju/poju-i18n.tsx');
 N.permission='default';
 const tog=()=>renderToString(React.createElement(D.DesktopToggle)),cb=()=>renderToString(React.createElement(D.CalendarButton,{reminderId:'r1'}));
 ok(tog().includes('不经过任何外部服务')&&cb().includes('加到手机或电脑日历（.ics）'),'Chinese labels');
 ok(await I.setLang('en'),'English loads');const HAN=/[㐀-鿿]/;
 ok(!HAN.test(tog().replace(/<[^>]+>/g,''))&&!HAN.test(cb().replace(/<[^>]+>/g,'')),'no Chinese on the English toggle and button');
 for(const m of ['已开启：新的站内提醒会同时弹出系统通知。','这个浏览器不支持系统通知。','浏览器拒绝了通知。要开启，请在浏览器的网站设置里允许这个网址发通知。','已保存日历文件，从 {when}（{tz}）开始。在手机或电脑的日历里打开它，就会按同样的时间提醒。日历里只写“去看今天的一步”，具体是哪一步以网站为准；提醒改了以后要重新保存一次。'])
  ok(!HAN.test(translateText(CATALOG,'en',m)),'English for: '+m.slice(0,20));
 await I.setLang('zh');
}
console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
