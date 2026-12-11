// A report is an account-owned record. Reading or reviewing it does not run a job or change billing.
import {z} from 'zod';
import {KIND} from '../../unified/domain';
import {looksLikeServiceCredential} from '../../unified/service-recovery';
import {uFail} from '../../unified/errors';
import {effectiveReview,OPS_PAGE,opsReviewSchema,serviceIssueInput,serviceIssueSchema,type ServiceIssueList,type ServiceIssueView} from '../../unified/operations';
import {addRoutes,parse} from './api';
import {commit,recordVersionGuard,uid,type Ctx,type Plan} from './db';
import {contextThread} from './workspace-context';

async function createIssue(c:Ctx,body:unknown,op:Plan['op']){
 if(c.demo)uFail('DEMO_ONLY','示例空间不提交真实服务问题。');
 const input=parse(serviceIssueInput,body);
 if(looksLikeServiceCredential(input.note))uFail('VALIDATION_FAILED','说明中疑似含有密钥，请先删除。');
 const target=input.thread?await contextThread(c,input.thread):null;
 const task=target?.custom??target?.plan;
 const guards=task?[recordVersionGuard(c.owner,task.kind,task.id,task.version)]:[];
 const id=uid(),data={reason:input.reason,thread:input.thread??null,note:input.note,restored:false};
 const out=await commit(c,{op,guards,
  create:[{kind:KIND.serviceIssue,id,parentId:input.thread,state:'open',data}],
  audit:[{action:'operations.service_issue_create',kind:KIND.serviceIssue,id,meta:{reason:input.reason}}]
 },()=>({id}));
 return out.replayed?out.response:{id};
}

// Match the same standalone-task and legacy-plan eligibility used by contextThread during creation.
// Check ownership again on every read so deleted/archived targets never produce a misleading return link.
const selectIssue=`SELECT s.id,s.data,s.created_at createdAt,s.version,r.data reviewData,r.version reviewVersion,
 CASE WHEN s.parent_id NOT IN ('','general') AND (
  EXISTS(SELECT 1 FROM u_records t WHERE t.owner=s.owner AND t.kind='workspace_context' AND t.id=s.parent_id AND t.deleted_at IS NULL AND json_extract(t.data,'$.standalone')=1)
  OR EXISTS(SELECT 1 FROM u_records p WHERE p.owner=s.owner AND p.kind='guidance_plan' AND p.id=s.parent_id AND p.deleted_at IS NULL AND COALESCE(json_extract(p.data,'$.trial'),0)=0 AND COALESCE(json_extract(p.data,'$.state'),'')!='archived')
 ) THEN 1 ELSE 0 END taskAvailable
 FROM u_records s LEFT JOIN u_records r ON r.owner=s.owner AND r.kind='operations_review' AND r.id=(
  SELECT q.id FROM u_records q WHERE q.owner=s.owner AND q.kind='operations_review' AND q.parent_id=s.id
   AND q.deleted_at IS NULL AND json_extract(q.data,'$.category')='service'
   AND COALESCE(json_extract(q.data,'$.restored'),0)=COALESCE(json_extract(s.data,'$.restored'),0)
  ORDER BY q.updated_at DESC,q.id LIMIT 1)
 WHERE s.owner=? AND s.kind='service_issue' AND s.deleted_at IS NULL`;
type IssueRow={id:string;data:string;createdAt:string;version:number;reviewData:string|null;reviewVersion:number|null;taskAvailable:number};

function presentIssue(row:IssueRow):ServiceIssueView{
 const issue=serviceIssueSchema.parse(JSON.parse(row.data)),sourceToken='r:'+row.version;
 const review=row.reviewData?opsReviewSchema.parse(JSON.parse(row.reviewData)):null;
 const href=issue.thread==='general'?'#/conversation/general':issue.thread&&row.taskAvailable?'#/task/'+issue.thread:'#/';
 return {...issue,id:row.id,createdAt:row.createdAt,sourceToken,href,review,reviewVersion:row.reviewVersion??0,status:effectiveReview(sourceToken,review)};
}

async function listIssues(c:Ctx,query:URLSearchParams):Promise<ServiceIssueList>{
 const {offset}=parse(z.object({offset:z.coerce.number().int().min(0).max(100000).default(0)}).strict(),Object.fromEntries([...query].filter(([key])=>key!=='space')));
 const rows=(await c.db.prepare(selectIssue+' ORDER BY s.created_at DESC,s.id LIMIT ? OFFSET ?').bind(c.owner,OPS_PAGE+1,offset).all<IssueRow>()).results;
 return {items:rows.slice(0,OPS_PAGE).map(presentIssue),offset,nextOffset:rows.length>OPS_PAGE?offset+OPS_PAGE:null};
}

addRoutes([
 {method:'POST',path:'/operations/service-issues',idempotency:'required',handler:(c,r)=>createIssue(c,r.body,r.op!)},
 {method:'GET',path:'/operations/service-issues',handler:(c,r)=>listIssues(c,r.query)},
 {method:'GET',path:'/operations/service-issues/:id',handler:async(c,r)=>{
  const row=await c.db.prepare(selectIssue+' AND s.id=?').bind(c.owner,r.params.id).first<IssueRow>();
  if(!row)uFail('NOT_FOUND','这项内容不存在，或不属于当前账户。');
  return presentIssue(row);
 }},
]);
