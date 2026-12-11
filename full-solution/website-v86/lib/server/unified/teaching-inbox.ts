// Only explicitly addressed hand-ins for the authenticated author's own fixed versions. No learner activity tracking.
import {addRoutes,parse} from './api';
import {type Ctx,type Plan,DEMO_PREFIX} from './db';
import {KIND} from '../../unified/domain';
import {uFail} from '../../unified/errors';
import {teachingInboxQuery,reviewResponseSchema,INBOX_PAGE_SIZE,type InboxQuery} from '../../unified/teaching-inbox';
import {teacherReviewJoin,teacherReviewView,type JoinedTeacherReview} from './teacher-reviews';
import {returnHandInReview} from './sharing';

type Row={id:string;data:string;handinVersion:number;versionId:string;versionLabel:string;versionState:string;skillId:string;title:string}&JoinedTeacherReview;
const from=`FROM u_records h JOIN u_records v ON v.owner=? AND v.kind='${KIND.skillVersion}' AND v.deleted_at IS NULL
 AND v.id=json_extract(h.data,'$.versionId') AND json_extract(v.data,'$.sharedFrom') IS NULL AND COALESCE(json_extract(v.data,'$.sharedCopy'),0)=0 ${teacherReviewJoin}`;
const addressed=`h.kind='${KIND.handin}' AND h.state='sent' AND h.deleted_at IS NULL AND h.owner<>? AND substr(h.owner,1,${DEMO_PREFIX.length})<>?
 AND json_extract(h.data,'$.to')=? AND h.id='h-'||json_extract(h.data,'$.attemptId')`;
const columns=`h.id,h.data,h.version handinVersion,v.id versionId,json_extract(v.data,'$.version') versionLabel,
 json_extract(v.data,'$.state') versionState,json_extract(v.data,'$.skillId') skillId,json_extract(v.data,'$.guidance.title') title,r.id reviewId,r.data reviewData`;
const baseArgs=(c:Ctx)=>[c.owner,c.owner,DEMO_PREFIX,c.owner];
function filters(q:InboxQuery){const terms:string[]=[],values:unknown[]=[];
 if(q.skill!=='all'){terms.push("json_extract(v.data,'$.skillId')=?");values.push(q.skill);}
 if(q.version!=='all'){terms.push('v.id=?');values.push(q.version);}
 if(q.q){terms.push("(instr(lower(COALESCE(json_extract(h.data,'$.learner'),'')),lower(?))>0 OR instr(lower(COALESCE(json_extract(v.data,'$.guidance.title'),'')),lower(?))>0 OR instr(lower(COALESCE(json_extract(h.data,'$.instruction'),'')),lower(?))>0)");values.push(q.q,q.q,q.q);}
 return{sql:terms.length?' AND '+terms.join(' AND '):'',values};
}
function summary(row:Row){const d=JSON.parse(row.data);return{id:row.id,versionId:row.versionId,skillId:row.skillId,title:row.title??'',versionLabel:row.versionLabel,
 learner:d.learner,n:d.n,instruction:d.instruction,sentAt:d.sentAt,submittedAt:d.submittedAt,status:row.reviewId?'returned':'pending',returnedAt:row.reviewData?JSON.parse(row.reviewData).returnedAt:null};}
async function inbox(c:Ctx,query:URLSearchParams){
 const raw=Object.fromEntries(query);delete raw.space;const q=parse(teachingInboxQuery,raw),where=filters(q);
 if(c.demo)return{query:q,items:[],total:0,offset:q.offset,limit:INBOX_PAGE_SIZE,stats:{received:0,pending:0,returned:0,learners:0},versions:[],optionsTruncated:false,demo:true};
 const args=[...baseArgs(c),...where.values];
 const stats=await c.db.prepare(`SELECT COUNT(*) received,COALESCE(SUM(CASE WHEN r.id IS NULL THEN 1 ELSE 0 END),0) pending,
 COALESCE(SUM(CASE WHEN r.id IS NOT NULL THEN 1 ELSE 0 END),0) returned,COUNT(DISTINCT h.owner) learners ${from} WHERE ${addressed}${where.sql}`).bind(...args).first<{received:number;pending:number;returned:number;learners:number}>();
 const state=q.status==='all'?'':q.status==='pending'?' AND r.id IS NULL':' AND r.id IS NOT NULL',order=q.sort==='oldest'?'ASC':'DESC';
 const items=(await c.db.prepare(`SELECT ${columns} ${from} WHERE ${addressed}${where.sql}${state} ORDER BY h.created_at ${order},h.owner,h.id LIMIT ? OFFSET ?`).bind(...args,INBOX_PAGE_SIZE,q.offset).all<Row>()).results;
 const versions=(await c.db.prepare(`SELECT v.id,json_extract(v.data,'$.skillId') skillId,json_extract(v.data,'$.guidance.title') title,json_extract(v.data,'$.version') label,MAX(h.created_at) latest
 ${from} WHERE ${addressed} GROUP BY v.id ORDER BY latest DESC,v.id LIMIT 501`).bind(...baseArgs(c)).all<{id:string;skillId:string;title:string;label:string}>()).results;
 const safeStats=stats??{received:0,pending:0,returned:0,learners:0};
 return{query:q,items:items.map(summary),total:q.status==='all'?safeStats.received:q.status==='pending'?safeStats.pending:safeStats.returned,offset:q.offset,limit:INBOX_PAGE_SIZE,stats:safeStats,versions:versions.slice(0,500).map(({id,skillId,title,label})=>({id,skillId,title,label})),optionsTruncated:versions.length>500,demo:false};
}
/** Received snapshots remain reviewable after a teaching grant expires; only an addressed, nondeleted hand-in grants this view. */
async function work(c:Ctx,versionId:string,handinId:string){
 if(c.demo)uFail('NOT_FOUND','没有收到这一版作品。');
 const rows=(await c.db.prepare(`SELECT ${columns} ${from} WHERE ${addressed} AND v.id=? AND h.id=? LIMIT 2`).bind(...baseArgs(c),versionId,handinId).all<Row>()).results;
 if(rows.length!==1)uFail('NOT_FOUND','没有收到这一版作品。');const row=rows[0],d=JSON.parse(row.data);
 return{item:summary(row),handinVersion:row.handinVersion,version:{id:row.versionId,label:row.versionLabel,state:row.versionState,skillId:row.skillId,title:row.title??''},
 handin:{id:row.id,learner:d.learner,n:d.n,instruction:d.instruction,fields:d.fields,aiDrafted:d.aiDrafted,...(d.teachingEvidence?{teachingEvidence:d.teachingEvidence}:{}),criteria:d.criteria,feedback:d.feedback,sentAt:d.sentAt,submittedAt:d.submittedAt,teacherReview:teacherReviewView(row)}};
}
async function respond(c:Ctx,versionId:string,handinId:string,body:unknown,op:Plan['op']){
 const p=parse(reviewResponseSchema,body);await work(c,versionId,handinId);
 return returnHandInReview(c,versionId,handinId,{field:p.field,comment:p.comment},{op,handinVersion:p.handinVersion});
}
addRoutes([
 {method:'GET',path:'/teaching/inbox',handler:(c,r)=>inbox(c,r.query)},
 {method:'GET',path:'/teaching/inbox/:versionId/:handinId',handler:(c,r)=>work(c,r.params.versionId,r.params.handinId)},
 {method:'POST',path:'/teaching/inbox/:versionId/:handinId/review',idempotency:'required',handler:(c,r)=>respond(c,r.params.versionId,r.params.handinId,r.body,r.op!)},
]);
