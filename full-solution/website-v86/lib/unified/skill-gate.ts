// 方法工作室 publishing gate (2026-11-12). Every condition is checked by the server for the draft's current content hash
// and each unmet one is listed; nothing here can be overridden by a recommendation (an AI suggestion to publish is not a
// condition). Tests, the author's confirmation of key rules and of material rights all bind to the content hash, so an
// edit makes them stale. Network access or tools the platform does not have are refused for group or public requests and
// need an explicit acknowledgement for a private version; installing never grants them either way. Pure: no I/O.
import {structuralProblems,unknownTools,PLATFORM_TOOLS,type Guidance} from './skill-schema';
import {coverage,type SandboxRun} from './skill-runtime';
import {schemaProblems,aiPending,semverParts,semverCmp,type Draft,type Provenance,type SchemaProblem} from './skill-draft';
import {teachingIssues,TEACHING_ISSUE_TEXT,skillQuality} from './skill-quality';

export type StoredResult={testId:string;category:string|null;inferred:boolean;verdict:'pass'|'fail'|'unchecked';reason:string;trace:{at:string;ok:boolean;detail:string}[];output:unknown;input?:Record<string,unknown>;expected?:string;
 /** a trial sample (2026-11-15): the step it was run at and whose work it stands for */
 step?:string;persona?:string|null};
export type GateCheck={id:'schema'|'structure'|'demo'|'ai_fields'|'rights'|'tests'|'failing'|'permissions'|'author'|'verification'|'version'|'visibility'|'upstream'|'sources'|'teaching'|'delivery';ok:boolean;message:string;items:string[];problems?:SchemaProblem[];needsAck?:boolean};
export const CATEGORY_LABEL:Record<string,string>={typical:'典型用户',weak_or_missing:'基础不足或材料缺失',boundary_or_misuse:'边界或误用'};
export const PERMITTED_RIGHTS=['own_work','licensed','permission_granted','public_domain'] as const;

/** Coverage for publishing: a test counts only when it passed (by the program, or confirmed by the author after
 *  reading its trace) and its category was written by the author or confirmed together with the result. */
export function gateCoverage(results:StoredResult[],confirmed:readonly string[]){
 const runs=results.map(r=>({testId:r.testId,category:{category:r.inferred&&!confirmed.includes(r.testId)?null:(r.category as any),inferred:r.inferred},input:{},trace:[],output:r.output,verdict:r.verdict,reason:r.reason}) as unknown as SandboxRun);
 const c=coverage(runs,confirmed);
 const awaiting=results.filter(r=>r.verdict!=='fail'&&!confirmed.includes(r.testId)&&(r.verdict==='unchecked'||r.inferred)).map(r=>r.testId);
 return{...c,awaiting};
}

export type GateInput={
 demoSpace:boolean;draft:Draft;draftHash:string;provenance:Record<string,Provenance>;
 /** Latest test run for the current content hash, or null. */
 run:{results:StoredResult[]}|null;
 /** A run exists, but for an earlier content hash. */
 staleRun:boolean;
 confirmedTests:string[];authorConfirmed:boolean;rightsConfirmed:boolean;
 latestVersion:string|null;
 /** Content hash and visibility the latest version was published from; the same content again is not a new version. */
 latestSame?:{draftHash:string|null;visibility:string}|null;
 publish:{version:string;visibility:Guidance['visibility'];group:string[];acknowledgeRisks:boolean};
 /** An adapted method (2026-11-12 续八): where it came from and whether its license lets it be passed on. */
 upstream?:{source:string;license:string|null;redistributable:boolean}|null;
 /** The author stated they wrote the original or have its author's permission to publish it onward. */
 upstreamPermission?:boolean;
};
export function gateChecks(g:GateInput):GateCheck[]{
 const out:GateCheck[]=[];const d=g.draft;
 if(d.teaching){const issues=teachingIssues(d);const q=skillQuality(d,{run:g.run});
  const coverage=q.trials.personas.every(persona=>persona.cases>0)&&q.trials.independentCases>0&&!q.trials.independentMissing.length;
  const items=issues.map(issue=>TEACHING_ISSUE_TEXT[issue.code]);
  if(!coverage)items.push('请用当前内容完成四类学生的试学用例，并覆盖独立练习。');
  out.push({id:'teaching',ok:!issues.length&&coverage,message:issues.length||!coverage?'教学设计或分层试学还需要补充。':'教学设计与模拟覆盖已配置，实际学习效果仍需验证。',items});}
 const sp=schemaProblems(d);
 out.push(sp.length?{id:'schema',ok:false,message:`格式还不完整：有 ${sp.length} 处需要填写或修正。`,items:[],problems:sp}:{id:'schema',ok:true,message:'格式完整，符合 guidance.json。',items:[]});
 const st=sp.length?[]:structuralProblems(d as Guidance);
 out.push(sp.length?{id:'structure',ok:false,message:'格式完整后才能检查步骤结构。',items:[]}:st.length?{id:'structure',ok:false,message:`步骤结构有 ${st.length} 个问题。`,items:st.map(p=>p.message)}:{id:'structure',ok:true,message:'步骤之间的去向一致，每一步都走得到。',items:[]});
 if(!g.demoSpace)out.push(d.is_demo?{id:'demo',ok:false,message:'这份草稿仍标着“示例”。真实空间不发布示例内容：改成你自己的内容后，取消示例标记。',items:[]}:{id:'demo',ok:true,message:'不是示例内容。',items:[]});
 else out.push({id:'demo',ok:true,message:'示例空间：发布的版本会一直标着示例。',items:[]});
 const pending=aiPending(d,g.provenance);
 out.push(pending.length?{id:'ai_fields',ok:false,message:`AI 推导的内容还有 ${pending.length} 处没有经过你确认。`,items:pending}:{id:'ai_fields',ok:true,message:'没有待确认的 AI 推导内容。',items:[]});
 const rights:string[]=[];
 if(!d.license.trim())rights.push('还没有写许可声明。');
 for(const m of d.materials)if(m.shareable&&!(PERMITTED_RIGHTS as readonly string[]).includes(m.rights))rights.push(`资料「${m.title||m.id}」标为可随版本分享，但权利不明。`);
 if(!g.rightsConfirmed)rights.push('还没有针对当前内容确认材料权利。');
 out.push(rights.length?{id:'rights',ok:false,message:'许可或材料权利还没有落实。',items:rights}:{id:'rights',ok:true,message:'许可已声明，材料权利已为当前内容确认。',items:[]});
 if(g.upstream){const u=g.upstream,lic=u.license??'没有写明';
  out.push(u.redistributable?{id:'upstream',ok:true,message:`改编自 ${u.source}（许可证 ${lic}），许可允许再分发；导出时会附上来源和原许可证。`,items:[]}
   :g.publish.visibility==='private'?{id:'upstream',ok:true,message:`改编自 ${u.source}（许可证：${lic}）。私有版本只给你自己用；发布给别人或推送到 GitHub，需要原作者授权。`,items:[]}
   :g.upstreamPermission?{id:'upstream',ok:true,message:`改编自 ${u.source}（许可证：${lic}）。你已确认是原作者，或已获得原作者授权。`,items:[]}
   :{id:'upstream',ok:false,message:`改编自 ${u.source}，原许可证（${lic}）不允许或没有写明再分发。发布给别人前，请先确认你是原作者或已获得原作者授权。`,items:[]});}
 if(!g.run)out.push({id:'tests',ok:false,message:g.staleRun?'内容改过（指纹变了），之前的测试不再算数，请重新运行。':'还没有运行测试。',items:[]});
 else{const cv=gateCoverage(g.run.results,g.confirmedTests);const lack=cv.categories.filter(c=>c.passed===0).map(c=>`「${CATEGORY_LABEL[c.category]}」类别还没有通过的测试。`);
  if(cv.awaiting.length)lack.push(`有 ${cv.awaiting.length} 条测试等你看过轨迹后确认。`);
  // every test without a machine expectation (or with a guessed category) is read and confirmed by the author first
  out.push(cv.categories.every(c=>c.passed>0)&&!cv.awaiting.length?{id:'tests',ok:true,message:'三类测试都有通过的用例（针对当前内容）。',items:[]}:{id:'tests',ok:false,message:cv.categories.every(c=>c.passed>0)?'还有测试等你看过轨迹后确认。':'测试还没有覆盖三类情形。',items:lack});}
 const fails=g.run?g.run.results.filter(r=>r.verdict==='fail').map(r=>r.testId):[];
 out.push(!g.run?{id:'failing',ok:false,message:'还没有当前内容的测试结果。',items:[]}:fails.length?{id:'failing',ok:false,message:`有 ${fails.length} 条测试没有通过；失败的测试不能被跳过。`,items:fails}:{id:'failing',ok:true,message:'没有失败的测试。',items:[]});
 const unknown=unknownTools(d.permissions.tools);const risky=[...(unknown.length?[`声明了平台没有的工具：${unknown.join('、')}。`]:[]),...(d.permissions.network?['声明了网络访问。']:[])];
 if(!risky.length)out.push({id:'permissions',ok:true,message:d.permissions.tools.length?`只声明了平台允许的工具（${d.permissions.tools.join('、')}），没有网络访问；实际授予由安装时决定。`:'没有声明任何工具，也没有网络访问。',items:[]});
 else if(g.publish.visibility!=='private')out.push({id:'permissions',ok:false,message:'指定群体或申请公开的版本不允许这些权限。',items:risky});
 else out.push(g.publish.acknowledgeRisks?{id:'permissions',ok:true,message:'你已确认：这些权限在安装时不会被授予。',items:risky}:{id:'permissions',ok:false,message:'私有发布需要你明确确认：安装时这些权限不会被授予。',items:risky,needsAck:true});
 out.push(g.authorConfirmed?{id:'author',ok:true,message:'你已确认当前内容的关键规则。',items:[]}:{id:'author',ok:false,message:'还没有针对当前内容确认关键规则。',items:[]});
 out.push(d.author.verification==='self_declared'?{id:'verification',ok:true,message:'作者自述（身份核验与机构授权未接入）。',items:[]}:{id:'verification',ok:false,message:'这一版没有接入身份或机构核验，只能用“作者自述”。',items:[]});
 const v=g.publish.version;
 out.push(!semverParts(v)?{id:'version',ok:false,message:'版本号格式应为 1.0.0 这样的三段数字。',items:[]}:g.latestVersion&&semverCmp(v,g.latestVersion)<=0?{id:'version',ok:false,message:`版本号要大于已发布的 ${g.latestVersion}。`,items:[]}:g.latestSame&&g.latestSame.draftHash===g.draftHash&&g.latestSame.visibility===g.publish.visibility?{id:'version',ok:false,message:`内容和已发布的 ${g.latestVersion} 一样；改动内容后再发布新版本。`,items:[]}:{id:'version',ok:true,message:`将发布为 ${v}。`,items:[]});
 const vis=g.publish.visibility;
 out.push(vis==='group'&&!g.publish.group.length?{id:'visibility',ok:false,message:'指定群体需要至少一位接收人。',items:[]}:{id:'visibility',ok:true,message:vis==='private'?'私有：只有你自己能看到和安装。':vis==='group'?`指定群体：记下了 ${g.publish.group.length} 位接收人。当前部署只有你本人能访问，这里只记录意图。`:'申请公开：只记录申请，不会开放公开访问。',items:[]});
 return out;
}
export const PLATFORM_TOOL_LIST=PLATFORM_TOOLS;
