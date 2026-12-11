// A reminder as a calendar file (2026-11-12 续十): iCalendar (RFC 5545), the format every phone and desktop calendar
// imports, so a daily reminder can ring on the person's own devices without any outside service. One VEVENT with the
// reminder's rule as RRULE, a display alarm at the event time, and a VTIMEZONE built from the IANA zone (the offsets
// and daylight-saving changes of the zone, read with Intl). Lines end with CRLF and are folded at 75 octets.
// Pure: no I/O.
import {type ReminderRule,zonedToUtc,nextRun} from './reminder-rules';

const DAYS=['SU','MO','TU','WE','TH','FR','SA'];
const pad=(n:number,w=2)=>String(Math.abs(n)).padStart(w,'0');
const fmtCache=new Map<string,Intl.DateTimeFormat>();
function wall(ms:number,tz:string){
 let f=fmtCache.get(tz);if(!f){f=new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});fmtCache.set(tz,f);}
 const p:Record<string,string>={};for(const x of f.formatToParts(new Date(ms)))p[x.type]=x.value;
 return{y:+p.year,mo:+p.month,d:+p.day,h:+p.hour%24,mi:+p.minute,s:+p.second};
}
/** Minutes east of UTC in `tz` at the instant `ms`. */
export function offsetMinutes(ms:number,tz:string){const w=wall(ms,tz);return Math.round((Date.UTC(w.y,w.mo-1,w.d,w.h,w.mi,w.s)-Math.floor(ms/1000)*1000)/60000);}
const offText=(m:number)=>(m<0?'-':'+')+pad(Math.floor(Math.abs(m)/60))+pad(Math.abs(m)%60);
const local=(w:{y:number;mo:number;d:number;h:number;mi:number;s?:number})=>`${w.y}${pad(w.mo)}${pad(w.d)}T${pad(w.h)}${pad(w.mi)}${pad(w.s??0)}`;
const utc=(ms:number)=>{const d=new Date(ms);return `${d.getUTCFullYear()}${pad(d.getUTCMonth()+1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;};

/** The instants in `year` where the zone's offset changes, found by a daily scan and a search to the minute. */
export function transitions(tz:string,year:number){
 const out:{at:number;from:number;to:number}[]=[];
 const start=Date.UTC(year,0,1),end=Date.UTC(year+1,0,1);let prev=offsetMinutes(start,tz);
 for(let t=start+864e5;t<=end;t+=864e5){
  const o=offsetMinutes(t,tz);if(o===prev)continue;
  let lo=t-864e5,hi=t;
  while(hi-lo>60000){const mid=lo+Math.max(1,Math.floor((hi-lo)/120000))*60000;if(offsetMinutes(mid,tz)===prev)lo=mid;else hi=mid;}
  out.push({at:hi,from:prev,to:o});prev=o;
 }
 return out;
}
/** Day of the month of the nth (1–5, or -1 = last) weekday `wd` (0 = Sunday) of a month. */
export function nthWeekday(y:number,mo:number,nth:number,wd:number){
 const days:number[]=[];const n=new Date(Date.UTC(y,mo,0)).getUTCDate();
 for(let d=1;d<=n;d++)if(new Date(Date.UTC(y,mo-1,d)).getUTCDay()===wd)days.push(d);
 return nth<0?days[days.length-1]:days[Math.min(nth,days.length)-1];
}
/** VTIMEZONE lines for `tz`: one STANDARD part for a zone without changes; otherwise one part per change in `year`,
 *  repeated yearly on the same weekday of the month (e.g. 2SU = second Sunday, -1SU = last Sunday). */
export function vtimezone(tz:string,year:number):string[]{
 const out=['BEGIN:VTIMEZONE','TZID:'+tz];
 const ts=transitions(tz,year);
 if(!ts.length){const o=offsetMinutes(Date.UTC(year,0,1),tz);out.push('BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:'+offText(o),'TZOFFSETTO:'+offText(o),'END:STANDARD');}
 for(const x of ts){
  const w=new Date(x.at+x.from*60000);const y=w.getUTCFullYear(),mo=w.getUTCMonth()+1,d=w.getUTCDate(),wd=w.getUTCDay();
  const last=d+7>new Date(Date.UTC(y,mo,0)).getUTCDate();const nth=last?-1:Math.ceil(d/7);
  const kind=x.to>x.from?'DAYLIGHT':'STANDARD';
  // the yearly rule starts in 1970, so dates early in the event's year are covered too (the rule is this year's rule)
  out.push('BEGIN:'+kind,'DTSTART:'+local({y:1970,mo,d:nthWeekday(1970,mo,nth,wd),h:w.getUTCHours(),mi:w.getUTCMinutes()}),`RRULE:FREQ=YEARLY;BYMONTH=${mo};BYDAY=${nth}${DAYS[wd]}`,
   'TZOFFSETFROM:'+offText(x.from),'TZOFFSETTO:'+offText(x.to),'END:'+kind);
 }
 out.push('END:VTIMEZONE');return out;
}
/** TEXT value escaping (RFC 5545 3.3.11). */
export const escapeText=(s:string)=>s.replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
/** Fold a content line to at most 75 octets per physical line, never inside a UTF-8 character. */
export function fold(line:string):string{
 const enc=new TextEncoder();const parts:string[]=[];let cur='',size=0,limit=75;
 for(const ch of line){const n=enc.encode(ch).length;if(size+n>limit){parts.push(cur);cur='';size=0;limit=74;}cur+=ch;size+=n;}
 parts.push(cur);return parts.join('\r\n ');
}
export type IcsReminder={id:string;rule:ReminderRule;timezone:string;startMs:number;until:string|null;remaining:number|null;
 quiet?:{start:string;end:string}|null;sequence?:number};
const minutes=(s:string)=>{const [a,b]=s.split(':').map(Number);return a*60+b;};
const quietHolds=(m:number,q:{start:string;end:string})=>{const s=minutes(q.start),e=minutes(q.end);return s===e?false:s<e?m>=s&&m<e:m>=s||m<e;};
/** The end of the reminder as an instant: a date means the end of that local day. */
export const untilInstant=(until:string,tz:string)=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(until);return m?zonedToUtc(+m[1],+m[2],+m[3],23,59,tz):Date.parse(until);};
/** The calendar file of one reminder. The series starts on the day of its next regular time, at the rule's own time
 *  (moved to the end of quiet hours when it falls inside them, as on the site), so a one-off shift of the next time
 *  (a held catch-up, a daylight-saving gap) does not move the whole series. With both an end date and a number of
 *  times, the smaller wins. */
export function reminderIcs(r:IcsReminder,o:{summary:string;description:string;url:string|null;stampMs:number;lang:string}):string{
 const day=wall(r.startMs,r.timezone);
 let at=minutes(r.rule.time);if(r.quiet&&quietHolds(at,r.quiet))at=minutes(r.quiet.end);
 const w=r.rule.kind==='once'?{y:+r.rule.date.slice(0,4),mo:+r.rule.date.slice(5,7),d:+r.rule.date.slice(8,10),h:Math.floor(at/60),mi:at%60}:{y:day.y,mo:day.mo,d:day.d,h:Math.floor(at/60),mi:at%60};
 const rule:string[]=[];
 if(r.rule.kind==='daily')rule.push('FREQ=DAILY');
 if(r.rule.kind==='weekly')rule.push('FREQ=WEEKLY','BYDAY='+[...r.rule.weekdays].sort().map(d=>DAYS[d]).join(','));
 if(rule.length){
  const end=r.until?untilInstant(r.until,r.timezone):null;
  if(r.remaining!==null&&end!==null){
   // how many times fall before the end date, counted from the first one
   let n=0;for(let t=r.startMs-60_000;n<r.remaining;){const x=nextRun(r.rule,r.timezone,t,r.quiet??null,end);if(x===null)break;n++;t=x;}
   rule.push('COUNT='+Math.max(1,n));
  }
  else if(r.remaining!==null)rule.push('COUNT='+Math.max(1,r.remaining));
  else if(end!==null)rule.push('UNTIL='+utc(end));
 }
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Poju AI//Reminders//'+o.lang.toUpperCase(),'CALSCALE:GREGORIAN','METHOD:PUBLISH',
  ...vtimezone(r.timezone,w.y),
  'BEGIN:VEVENT','UID:reminder-'+r.id+'@poju.local','DTSTAMP:'+utc(o.stampMs),...(r.sequence!==undefined?['SEQUENCE:'+r.sequence]:[]),`DTSTART;TZID=${r.timezone}:`+local({...w,s:0}),'DURATION:PT15M',
  ...(rule.length?['RRULE:'+rule.join(';')]:[]),
  'SUMMARY:'+escapeText(o.summary),'DESCRIPTION:'+escapeText(o.description),...(o.url?['URL:'+o.url]:[]),'TRANSP:TRANSPARENT',
  'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+escapeText(o.summary),'TRIGGER:PT0M','END:VALARM',
  'END:VEVENT','END:VCALENDAR'];
 return lines.map(fold).join('\r\n')+'\r\n';
}
