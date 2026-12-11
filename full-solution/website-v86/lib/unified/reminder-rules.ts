// Reminder schedule rules (2026-11-12). Times are the person's wall-clock time in an IANA time zone and are stored as
// UTC instants. Daylight-saving policy: a local time that does not exist (clocks jump forward) fires at the first minute
// after the gap; a local time that happens twice (clocks go back) fires once, at the first occurrence. A time inside
// quiet hours moves to the end of the quiet hours on that day. Pure: no I/O.
import {z} from 'zod';

const hm=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const reminderRuleSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('once'),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),time:hm}).strict(),
 z.object({kind:z.literal('daily'),time:hm}).strict(),
 z.object({kind:z.literal('weekly'),weekdays:z.array(z.number().int().min(0).max(6)).min(1).max(7),time:hm}).strict(),
]);
export type ReminderRule=z.infer<typeof reminderRuleSchema>;
export const quietSchema=z.object({start:hm,end:hm}).strict().nullable();

export function isTimeZone(tz:string){try{new Intl.DateTimeFormat('en-US',{timeZone:tz});return true;}catch{return false;}}

type Parts={y:number;mo:number;d:number;h:number;mi:number;wd:number};
const fmtCache=new Map<string,Intl.DateTimeFormat>();
function parts(ms:number,tz:string):Parts{
 let f=fmtCache.get(tz);if(!f){f=new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',weekday:'short'});fmtCache.set(tz,f);}
 const p:Record<string,string>={};for(const x of f.formatToParts(new Date(ms)))p[x.type]=x.value;
 return{y:+p.year,mo:+p.month,d:+p.day,h:+p.hour%24,mi:+p.minute,wd:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday)};
}
const offsetAt=(ms:number,tz:string)=>{const p=parts(ms,tz);return Date.UTC(p.y,p.mo-1,p.d,p.h,p.mi)-Math.floor(ms/60000)*60000;};

/** The UTC instant of a local wall-clock time, with the DST policy above. */
export function zonedToUtc(y:number,mo:number,d:number,h:number,mi:number,tz:string):number{
 const wall=Date.UTC(y,mo-1,d,h,mi);
 const cands=[...new Set([offsetAt(wall-36e5*14,tz),offsetAt(wall,tz),offsetAt(wall+36e5*14,tz)])].map(o=>wall-o).sort((a,b)=>a-b);
 const exact=cands.filter(t=>{const p=parts(t,tz);return p.y===y&&p.mo===mo&&p.d===d&&p.h===h&&p.mi===mi;});
 if(exact.length)return exact[0];// twice → first occurrence
 // In a gap: walk forward minute by minute (gaps are at most a few hours) to the first valid local minute.
 let t=Math.min(...cands);for(let i=0;i<24*60;i++,t+=6e4){const p=parts(t,tz);if(Date.UTC(p.y,p.mo-1,p.d,p.h,p.mi)>=wall)return t;}
 return Math.min(...cands);
}
const mins=(s:string)=>{const [a,b]=s.split(':').map(Number);return a*60+b;};
const inQuiet=(m:number,q:{start:string;end:string})=>{const s=mins(q.start),e=mins(q.end);return s===e?false:s<e?m>=s&&m<e:m>=s||m<e;};

/** The next time to fire strictly after `afterMs`, or null when the rule has no more times before `untilMs`. */
export function nextRun(rule:ReminderRule,tz:string,afterMs:number,quiet:{start:string;end:string}|null=null,untilMs:number|null=null):number|null{
 const start=parts(afterMs,tz);
 for(let i=0;i<400;i++){
  const day=new Date(Date.UTC(start.y,start.mo-1,start.d+i));const y=day.getUTCFullYear(),mo=day.getUTCMonth()+1,d=day.getUTCDate(),wd=day.getUTCDay();
  const iso=`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  if(rule.kind==='once'&&iso!==rule.date)continue;
  if(rule.kind==='weekly'&&!rule.weekdays.includes(wd))continue;
  let m=mins(rule.time);
  if(quiet&&inQuiet(m,quiet))m=mins(quiet.end);
  const t=zonedToUtc(y,mo,d,Math.floor(m/60),m%60,tz);
  if(t<=afterMs)continue;
  if(untilMs!==null&&t>untilMs)return null;
  return t;
 }
 return null;
}
/** Local wall-clock text of an instant, for the page and the inbox (e.g. 2026-11-13 09:00). */
export function localText(ms:number,tz:string){const p=parts(ms,tz);return `${p.y}-${String(p.mo).padStart(2,'0')}-${String(p.d).padStart(2,'0')} ${String(p.h).padStart(2,'0')}:${String(p.mi).padStart(2,'0')}`;}
