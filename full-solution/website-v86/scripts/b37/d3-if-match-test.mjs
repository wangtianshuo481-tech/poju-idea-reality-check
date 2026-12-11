// v3 spec/00 §56 (2026-11-15): a draft change carries If-Match with the revision the editor last saw; a different one is
// a failed condition, answered 412 PRECONDITION_FAILED with what to do next. Without the header the body's `version`
// decides as before (409 VERSION_CONFLICT, kept for compatibility). In-memory database, no model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const h=await createUnifiedHost({owner:'im-a'});
try{
 const id=(await h.ok('POST','/skills/drafts',{title:'订单表去重'},{idem:'im-create-0001'})).skillId;
 let sk=(await h.ok('GET','/skills/'+id)).skill;const v1=sk.version;
 const patch=(version,ifm,description)=>h.http('PATCH',`/skills/${id}/draft`,{version,draft:{description}},ifm===undefined?{}:{headers:{'if-match':ifm}});
 let r=await patch(v1,`"${v1}"`,'第一次修改');eq(r.status,200,'the revision the editor saw: saved');
 sk=(await h.ok('GET','/skills/'+id)).skill;const v2=sk.version;ok(v2>v1,'and the revision moves on');
 r=await patch(v2,`"${v1}"`,'从旧页面改');
 eq([r.status,r.body.error?.code],[412,'PRECONDITION_FAILED'],'an editor holding an older revision gets 412');
 ok(r.body.error.next&&r.body.error.message,'with what happened and what to do next');
 eq((await h.ok('GET','/skills/'+id)).skill.draft.description,'第一次修改','and nothing was written');
 r=await patch(v2,`W/"${v2}"`,'弱校验也可以');eq(r.status,200,'a weak ETag of the current revision is accepted');
 const v3=(await h.ok('GET','/skills/'+id)).skill.version;
 r=await patch(v1,undefined,'没有 If-Match');eq([r.status,r.body.error?.code],[409,'VERSION_CONFLICT'],'without If-Match the body version decides (409, as before)');
 r=await patch(v3,'"abc"','乱写的条件');eq(r.status,412,'a condition that is not a revision fails');
 r=await patch(v3,'*','任何版本');eq(r.status,200,'* matches any revision');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
