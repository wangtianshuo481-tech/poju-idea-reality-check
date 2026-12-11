// v3 D3 (2026-11-14): skill share grants (the handoff's SkillShareGrant) — what an author allows one named recipient to do
// with one fixed version, until when. This module holds the only reads that cross accounts, and each is narrow:
//  · a grant is read by its id, and only its own recipient (the signed-in account, never the sample space) gets it;
//  · the author's version is read only through a live grant that names it.
// Everything a recipient does with a shared skill lives in their own space (a frozen copy of the version, their plans,
// work and feedback): the author and other recipients never see it. When a grant is revoked or expires, the copy counts
// as disabled: it opens nothing new and its steps stop; what the recipient already made stays theirs.
// Owner-only deployment (lib/access-policy.ts): today no other account can sign in, so grants take effect only once
// accounts are opened — a decision that stays with the owner. Pure helpers plus two queries; no routes here.
import {type Ctx,type Rec,type Plan,at,recordVersionGuard} from './db';
import {KIND} from '../../unified/domain';

export type GrantAction='open'|'start';
export type GrantData={skillVersionId:string;skillId:string;title:string;version:string;authorName:string;recipient:string;purpose:string;
 allowedActions:GrantAction[];materialIds:string[];expiresAt:string;revokedAt:string|null;revokeReason:string|null};
/** Kept on a recipient's frozen copy of a shared version. */
export type SharedFrom={grantId:string;authorOwner:string;versionId:string};
export const GRANT_GONE='分享这个技能的授权已经撤回或到期：不能再打开它，用它的步骤停止执行；你已有的作品和反馈保留。';
export const AUTHOR_DISABLED='作者因安全原因停用了这个版本：用它的步骤停止执行；你已有的作品和反馈保留。';
export const AUTHOR_WITHDRAWN='作者撤回了这个版本：已经开始的可以继续，不能再用它开始新的。';

type Row={owner:string;kind:string;id:string;parent_id:string;case_id:string;version:number;state:string;demo:number;created_at:string;updated_at:string;deleted_at:string|null;data:string};
const COLS='owner,kind,id,parent_id,case_id,version,state,demo,created_at,updated_at,deleted_at,data';
const toRec=<T>(r:Row):Rec<T>=>({kind:r.kind,id:r.id,parentId:r.parent_id,caseId:r.case_id,version:r.version,state:r.state,demo:!!r.demo,createdAt:r.created_at,updatedAt:r.updated_at,deletedAt:r.deleted_at,data:JSON.parse(r.data) as T});

export const grantStatus=(g:GrantData,nowIso:string):'active'|'revoked'|'expired'=>g.revokedAt?'revoked':g.expiresAt<=nowIso?'expired':'active';

/** A grant addressed to the signed-in account, wherever its author keeps it; null for anyone else (not found and not
 *  yours look the same). The sample space never receives grants. */
export async function grantForRecipient(c:Ctx,grantId:string):Promise<{owner:string;rec:Rec<GrantData>}|null>{
 if(c.demo||typeof grantId!=='string'||!/^[\w-]{1,100}$/.test(grantId))return null;
 // only a grant naming this account; ids are server-made and grants are never imported (D3 review)
 const r=await c.db.prepare(`SELECT ${COLS} FROM u_records WHERE kind=? AND id=? AND json_extract(data,'$.recipient')=? AND owner<>? AND deleted_at IS NULL`).bind(KIND.grant,grantId,c.account,c.owner).first<Row>();
 if(!r)return null;
 const rec=toRec<GrantData>(r);
 return rec.data.recipient===c.account?{owner:r.owner,rec}:null;
}
/** Grants addressed to the signed-in account, newest first. */
export async function grantsForRecipient(c:Ctx,limit=200):Promise<{owner:string;rec:Rec<GrantData>}[]>{
 if(c.demo)return[];
 const rs=(await c.db.prepare(`SELECT ${COLS} FROM u_records WHERE kind=? AND json_extract(data,'$.recipient')=? AND owner<>? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT ?`).bind(KIND.grant,c.account,c.owner,limit).all<Row>()).results;
 return rs.map(r=>({owner:r.owner,rec:toRec<GrantData>(r)}));
}
/** The author's version a live grant names — the one read of another account's content. */
export async function grantedVersion<T>(c:Ctx,g:{owner:string;rec:Rec<GrantData>}):Promise<Rec<T>|null>{
 if(grantStatus(g.rec.data,at(c))!=='active')return null;
 const r=await c.db.prepare(`SELECT ${COLS} FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL`).bind(g.owner,KIND.skillVersion,g.rec.data.skillVersionId).first<Row>();
 if(!r)return null;const v=toRec<T>(r);
 // a version that is itself someone else's copy is never passed on
 return (v.data as {sharedFrom?:unknown}).sharedFrom?null:v;
}
/** A recipient's copy of a shared version, as it stands now: when the grant is gone (revoked, expired, start no longer
 *  allowed, or not this account's), it reads as disabled with GRANT_GONE as the reason. Other versions pass unchanged. */
export async function withGrant<T>(c:Ctx,v:Rec<T>|null,writeGuards?:NonNullable<Plan['guards']>):Promise<Rec<T>|null>{
 const sf=(v?.data as {sharedFrom?:SharedFrom|null}|undefined)?.sharedFrom;
 if(!v||!sf)return v;
 const off=(reason:string)=>({...v,data:{...v.data,state:'disabled',disabled:{reason,at:at(c)}} as T});
 // the grant, read where its author keeps it (D3 review)
 const gr=c.demo?null:await c.db.prepare(`SELECT ${COLS} FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL`).bind(sf.authorOwner,KIND.grant,sf.grantId).first<Row>();
 let g=gr?{owner:gr.owner,rec:toRec<GrantData>(gr)}:null;
 const ok=(x:{owner:string;rec:Rec<GrantData>}|null)=>!!x&&x.owner!==c.owner&&x.rec.data.recipient===c.account&&x.rec.data.skillVersionId===sf.versionId&&grantStatus(x.rec.data,at(c))==='active'&&x.rec.data.allowedActions.includes('start');
 // (review) the copy holds the materials of the share it was made from: another share revives it only when it gives
 // every one of them (otherwise the copy would keep what the author no longer shares; a fresh start takes the new cut)
 const held=(((v.data as {guidance?:{materials?:{id:string}[]}}).guidance?.materials)??[]).map(m=>m.id);
 const covers=(x:{rec:Rec<GrantData>})=>held.every(id=>x.rec.data.materialIds.includes(id));
 // 2026-11-16 (walk): access follows the permission as it stands now. When the share this copy came from is withdrawn
 // but its author has shared the same version with this account again (start allowed), the copy goes on under that one
 if(!ok(g)&&!c.demo){const rs=(await c.db.prepare(`SELECT ${COLS} FROM u_records WHERE owner=? AND kind=? AND json_extract(data,'$.recipient')=? AND json_extract(data,'$.skillVersionId')=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 20`).bind(sf.authorOwner,KIND.grant,c.account,sf.versionId).all<Row>()).results;
  g=rs.map(r=>({owner:r.owner,rec:toRec<GrantData>(r)})).find(x=>ok(x)&&covers(x))??g;}
 if(!g||!ok(g))return off(GRANT_GONE);
 // the author's own version decides as well: disabled stops the copy; withdrawn lets what started go on (D3 review)
 const av=await grantedVersion<{state:string}>(c,g);
 if(!av||av.data.state==='disabled')return off(AUTHOR_DISABLED);
 writeGuards?.push(recordVersionGuard(g.owner,g.rec.kind,g.rec.id,g.rec.version),recordVersionGuard(g.owner,av.kind,av.id,av.version));
 if(av.data.state==='withdrawn')return{...v,data:{...v.data,state:'withdrawn',withdrawn:{reason:AUTHOR_WITHDRAWN,at:at(c),alternativeVersionId:null}} as T};
 return v;
}
/** Whether a version's "disabled" comes from a shared copy's grant or its author, rather than from this account. */
export const sharedStop=(reason:string|null|undefined)=>reason===GRANT_GONE||reason===AUTHOR_DISABLED;
