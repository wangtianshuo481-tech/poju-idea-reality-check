import {KIND} from '../../unified/domain';
import {FACULTY_SHORTLIST_LIMIT,facultyShortlistId,facultyShortlistPin,type FacultyShortlistPin} from '../../unified/faculty-shortlist';
import {uFail} from '../../unified/errors';
import {addRoutes,parse} from './api';
import {at,list,type Ctx} from './db';
import {refRevision} from './reflib';

const kind=KIND.facultyShortlist;

function needId(id:string){
 if(!facultyShortlistId.safeParse(id).success)uFail('NOT_FOUND','资料库里没有这一条。');
 return id;
}

function itemView(record:Awaited<ReturnType<typeof refRevision>>){
 if(!record)return null;
 const {kind,id,rev,state,updatedAt,data}=record;
 return {kind,id,rev,state,updatedAt,data};
}

async function shortlist(c:Ctx){
 const rows=await list<FacultyShortlistPin>(c,kind,{limit:FACULTY_SHORTLIST_LIMIT});
 const items=await Promise.all(rows.map(async({id,createdAt:addedAt,data:{rev}})=>
  ({id,rev,addedAt,item:itemView(await refRevision(c,'jp_faculty',id,rev))})));
 return {limit:FACULTY_SHORTLIST_LIMIT,items};
}

async function pin(c:Ctx,pathId:string,body:unknown){
 const id=needId(pathId),{rev}=parse(facultyShortlistPin,body);
 const record=await refRevision(c,'jp_faculty',id,rev);
 if(!record)uFail('NOT_FOUND','资料库里没有这一条。');
 const stamp=at(c);
 // Count and insert within the same database write. Concurrent tabs cannot displace another pin or exceed the cap.
 const [,read]=await c.db.batch([
  c.db.prepare(`INSERT INTO u_records(owner,kind,id,state,demo,created_at,updated_at,data)
   SELECT ?,?,?,'active',?,?,?,? WHERE (SELECT COUNT(*) FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL)<?
   ON CONFLICT(owner,kind,id) DO NOTHING`).bind(c.owner,kind,id,c.demo?1:0,stamp,stamp,JSON.stringify({rev}),c.owner,kind,FACULTY_SHORTLIST_LIMIT),
  c.db.prepare('SELECT created_at,data FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL').bind(c.owner,kind,id),
 ]);
 const row=read.results?.[0] as {created_at:string;data:string}|undefined;
 if(!row)uFail('STATE_CONFLICT','导师收藏已满。移除一位后可以添加。');
 if((JSON.parse(row.data) as FacultyShortlistPin).rev!==rev)uFail('VERSION_CONFLICT','已收藏这位导师的另一版本。请先移除原收藏，再保存新版本。');
 return {entry:{id,rev,addedAt:row.created_at,item:itemView(record)}};
}

async function unpin(c:Ctx,pathId:string){
 const id=needId(pathId);
 await c.db.prepare('DELETE FROM u_records WHERE owner=? AND kind=? AND id=?').bind(c.owner,kind,id).run();
 return {removedId:id};
}

addRoutes([
 {method:'GET',path:'/ref/faculty-shortlist',handler:shortlist},
 {method:'PUT',path:'/ref/faculty-shortlist/:id',handler:(c,r)=>pin(c,r.params.id,r.body)},
 {method:'DELETE',path:'/ref/faculty-shortlist/:id',handler:(c,r)=>unpin(c,r.params.id)},
]);
