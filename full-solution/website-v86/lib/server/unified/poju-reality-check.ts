import {addRoutes,Raw,type Req} from './api';
import {at,commit,get,type Ctx} from './db';
import {KIND,type SkillVersionData} from '../../unified/domain';
import {uFail} from '../../unified/errors';
import {POJU_CHECK_DOWNLOAD,POJU_CHECK_GUIDANCE,POJU_CHECK_INSTALL,POJU_CHECK_VERSION_ID} from '../../unified/poju-reality-check';
import {agentSkillName,checkAgentSkillPackage,exportFiles} from '../../unified/skill-package';
import {canonical,contentHash,structuralProblems} from '../../unified/skill-schema';
import {runSandboxTest} from '../../unified/skill-runtime';
import {writePackage} from '../../unified/safe-zip';
import {CATALOG} from '../../i18n/catalog';
import {contentLanguage,isContentLang,translate,type ContentLang,type Vars} from '../../i18n/core';

const guidance=POJU_CHECK_GUIDANCE;
const versionId=POJU_CHECK_VERSION_ID;

export async function installPojuCheck(c:Ctx){
 const current=async()=>{
  const saved=await get<SkillVersionData>(c,KIND.skillVersion,versionId,{deleted:true});
  if(!saved)return null;
  if(saved.deletedAt||!saved.data.system||saved.data.version!==guidance.version||saved.data.skillId!==guidance.skill_id
   ||canonical(saved.data.guidance)!==canonical(guidance))uFail('STATE_CONFLICT','这个技能版本已有记录，需要核对后再加入。');
  return {versionId,already:true};
 };
 const existing=await current();if(existing)return existing;
 const data:SkillVersionData={skillId:guidance.skill_id,version:guidance.version,guidance,contentHash:await contentHash(guidance),
  publishedAt:at(c),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:guidance.changelog,system:true};
 try{
  await commit(c,{create:[{kind:KIND.skillVersion,id:versionId,parentId:guidance.skill_id,state:'published',data}],
   audit:[{action:'builtin_skill.add',kind:KIND.skillVersion,id:versionId}]});
 }catch(e){const saved=await current();if(saved)return saved;throw e;}
 return {versionId,already:false};
}

export async function pojuCheckPackageFiles(lang:ContentLang){
 const T=(text:string,vars?:Vars)=>translate(CATALOG,lang,text,vars);
 const hash=await contentHash(guidance);
 const results=guidance.tests.map(test=>{
  const {category,...result}=runSandboxTest(guidance,test);
  return {...result,...category};
 });
 if(structuralProblems(guidance).length||results.some(result=>result.verdict!=='pass'))uFail('STATE_CONFLICT','这份技能包暂未通过检查。');
 const files=exportFiles(guidance,{contentHash:hash,testRun:{contentHash:hash,results},conversationOnly:true,T,contentText:T});
 const languageNote=T('SKILL.md 与兼容性说明使用所选语言。guidance.json 和 tests.json 保留固定版的中文记录，供站内导入和复核。站内内置版按界面语种显示，原始字段键、作品内容和版本指纹保持原样。');
 files['SKILL.md']+='\n'+languageNote+' '+ '[README](references/README.md)\n';
 files['references/README.md']=[`# ${T('阅读语言与原版')}`,'',languageNote,'',`## ${T('许可说明（原许可见 LICENSE.txt）')}`,'',T(guidance.license),'',
  `## ${T('本平台的程序测试结果')}`,'',...guidance.tests.map(test=>`- ${T(test.expected)} — ${T('通过')}`),''].join('\n');
 if(checkAgentSkillPackage(files).length)uFail('STATE_CONFLICT','这份技能包暂未通过检查。');
 return files;
}

export async function downloadPojuCheck(lang:ContentLang,onExport?:(bytes:number,files:number)=>Promise<void>){
 const files=await pojuCheckPackageFiles(lang);
 const bytes=writePackage(files);
 await onExport?.(bytes.length,Object.keys(files).length);
 const name=`${agentSkillName(guidance.skill_id)}-${guidance.version}${lang==='zh'?'':`-${lang}`}.zip`;
 return new Raw(new Response(bytes as BodyInit,{headers:{'Content-Type':'application/zip','Content-Language':lang,'Content-Disposition':`attachment; filename="${name}"`}}));
}

addRoutes([
 {method:'GET',path:POJU_CHECK_DOWNLOAD,handler:(c:Ctx,r:Req)=>{
  const lang=r.query.get('lang')??contentLanguage(c.lang);
  if(!isContentLang(lang))uFail('VALIDATION_FAILED','ZIP 语言只支持中文、English 和日本語。');
  return downloadPojuCheck(lang);
 }},
 {method:'POST',path:POJU_CHECK_INSTALL,handler:installPojuCheck},
]);
