import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { readFileSync,writeFileSync,mkdtempSync,readdirSync,rmSync,realpathSync,existsSync } from 'node:fs';
import { join,resolve,dirname } from 'node:path';
import { pathToFileURL,fileURLToPath } from 'node:url';

// Independent local test host. Only infrastructure identity, D1 and provider are
// synthetic. All product service/route logic is transpiled from current source.
// Nothing here is imported by the production app, and no outbound fetch exists.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export async function createIslandHost({owner='island-synthetic-owner',caller,rootPath=root,databasePath,ruleSources}={}){
 const dir=mkdtempSync(join(rootPath,'.island-review-'));const sql=new DatabaseSync(databasePath??':memory:');
 if(!databasePath)for(const name of readdirSync(join(rootPath,'drizzle')).filter(x=>/^\d+.*\.sql$/.test(x)).sort())sql.exec(readFileSync(join(rootPath,'drizzle',name),'utf8').replace(/--> statement-breakpoint/g,''));
 const faults={beforeBatch:null,beforeRun:null};
 class Statement{
  constructor(query,values=[]){this.query=query;this.values=values;}
  bind(...values){return new Statement(this.query,values);}
  runSync(){faults.beforeRun?.(this.query,this.values);const r=sql.prepare(this.query).run(...this.values);return {meta:{changes:Number(r.changes)}};}
  async run(){return this.runSync();}
  async first(){return sql.prepare(this.query).get(...this.values)||null;}
  async all(){return {results:sql.prepare(this.query).all(...this.values)};}
 }
 const db={prepare:query=>new Statement(query),batch:async statements=>{await faults.beforeBatch?.(statements);sql.exec('BEGIN');try{const result=statements.map(x=>x.runSync());sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const zodURL=pathToFileURL(join(realpathSync(join(rootPath,'node_modules/zod')),'index.js')).href;
 const modules={'breakthrough-methods':'lib/breakthrough-methods.ts','breakthrough-method-catalog':'lib/breakthrough-method-catalog.ts','skill-library':'lib/server/skill-library.ts','skill-library-types':'lib/skill-library-types.ts','skill-library-catalog':'lib/skill-library-catalog.ts','skill-import':'lib/skill-import.ts','workspace-index':'lib/server/workspace-index.ts','workspace-index-types':'lib/workspace-index-types.ts',creation:'lib/server/creation.ts',store:'lib/server/store.ts',model:'lib/server/model.ts',service:'lib/server/service.ts','experience-service':'lib/server/experience-service.ts','source-catalog':'lib/source-catalog.ts',studio:'lib/server/studio.ts','self-lifecycle':'lib/server/self-lifecycle.ts',capabilities:'lib/server/capabilities.ts','capability-types':'lib/capability-types.ts',market:'lib/server/market.ts','market-access':'lib/server/market-access.ts','market-payments':'lib/server/market-payments.ts','market-types':'lib/market-types.ts','studio-types':'lib/studio-types.ts'};
 if(existsSync(join(rootPath,'lib/server/manuscripts.ts'))){modules.manuscripts='lib/server/manuscripts.ts';modules['manuscript-types']='lib/manuscript-types.ts';}
 if(existsSync(join(rootPath,'lib/server/topics.ts'))){modules.topics='lib/server/topics.ts';modules['topic-types']='lib/topic-types.ts';}
 if(existsSync(join(rootPath,'lib/server/draft-preparation.ts'))){modules['draft-preparation']='lib/server/draft-preparation.ts';modules['draft-types']='lib/draft-types.ts';}
 if(existsSync(join(rootPath,'lib/server/draft-backup.ts')))modules['draft-backup']='lib/server/draft-backup.ts';
 if(existsSync(join(rootPath,'lib/server/start-task.ts')))modules['start-task']='lib/server/start-task.ts';
 if(existsSync(join(rootPath,'lib/server/temporary-tasks.ts')))modules['temporary-tasks']='lib/server/temporary-tasks.ts';
 if(existsSync(join(rootPath,'lib/long-report-types.ts')))modules['long-report-types']='lib/long-report-types.ts';
 if(existsSync(join(rootPath,'lib/server/long-reports.ts')))modules['long-reports']='lib/server/long-reports.ts';
 if(existsSync(join(rootPath,'lib/server/temporary-artifacts.ts')))modules['temporary-artifacts']='lib/server/temporary-artifacts.ts';
 if(existsSync(join(rootPath,'lib/temporary-artifact-types.ts')))modules['temporary-artifact-types']='lib/temporary-artifact-types.ts';
 if(existsSync(join(rootPath,'lib/temporary-task-types.ts')))modules['temporary-task-types']='lib/temporary-task-types.ts';
 for(const [name,file]of Object.entries({"material-provenance": "lib/material-provenance.ts", "material-deletion-types": "lib/material-deletion-types.ts", "material-deletion": "lib/server/material-deletion.ts", "reply-reliability-types": "lib/reply-reliability-types.ts", "reply-reliability": "lib/server/reply-reliability.ts", "continuity-types": "lib/continuity-types.ts", "completion-backup": "lib/server/completion-backup.ts"}))if(existsSync(join(rootPath,file)))modules[name]=file;
 for(const [name,file]of Object.entries({'author-tests':'lib/server/author-tests.ts','guidance-types':'lib/guidance-types.ts','guidance':'lib/server/guidance.ts','goal-changes':'lib/server/goal-changes.ts','experiences':'lib/server/experiences.ts','experience-types':'lib/experience-types.ts','grounding-types':'lib/grounding-types.ts','reply-evidence-schema':'lib/reply-evidence-schema.ts','grounding':'lib/server/grounding.ts','task-evidence':'lib/server/task-evidence.ts','task-navigator':'lib/server/task-navigator.ts','task-navigator-types':'lib/task-navigator-types.ts'}))if(existsSync(join(rootPath,file)))modules[name]=file;
 for(const [name,file]of Object.entries({'payment-webhooks':'lib/server/payment-webhooks.ts','webhook-signature':'lib/server/webhook-signature.ts','task-methods':'lib/server/task-methods.ts','task-self-context':'lib/server/task-self-context.ts','artifact-self-use':'lib/server/artifact-self-use.ts','rule-check':'lib/server/rule-check.ts','rule-check-types':'lib/rule-check-types.ts','task-method-types':'lib/task-method-types.ts','capability-attribution-server':'lib/server/capability-attribution.ts','capability-attribution-types':'lib/capability-attribution.ts','ai-usage':'lib/server/ai-usage.ts','ai-usage-types':'lib/ai-usage-types.ts'}))if(existsSync(join(rootPath,file)))modules[name]=file;
 for(const [name,file]of Object.entries({'product-types':'lib/product-types.ts','decision-types':'lib/decision-types.ts','coach-types':'lib/coach-types.ts','teach-types':'lib/teach-types.ts','product-kit':'lib/server/product-kit.ts',decisions:'lib/server/decisions.ts',coaching:'lib/server/coaching.ts',teaching:'lib/server/teaching.ts'}))if(existsSync(join(rootPath,file)))modules[name]=file;
 // Interface languages (2026-11-11): lib/i18n/x.ts becomes i18n-x.mjs.
 if(existsSync(join(rootPath,'lib/i18n')))for(const x of readdirSync(join(rootPath,'lib/i18n')).filter(x=>x.endsWith('.ts')))modules['i18n-'+x.slice(0,-3)]='lib/i18n/'+x;
 for(const group of ['locales','admission','teaching','tutoring','saved-library','learning-path','teaching-inbox','skill-release','roster-curation','teaching-plan','catalogue-read','student-workspace','method-delivery','work-growth','operations','experience','market','batch1','batch2','batch34','batch59']){
  const relative='lib/i18n/'+group;
  if(existsSync(join(rootPath,relative)))for(const file of readdirSync(join(rootPath,relative)).filter(name=>name.endsWith('.ts'))){
   modules[`i18n-${group}-${file.slice(0,-3)}`]=`${relative}/${file}`;
  }
 }
 for(const [name,file]of Object.entries(modules)){
  let source=readFileSync(join(rootPath,file),'utf8').replaceAll("from './capability-attribution'","from './capability-attribution-server.mjs'").replaceAll("from '../capability-attribution'","from './capability-attribution-types.mjs'").replace(/from ['"]zod['"]/g,`from '${zodURL}'`).replace(/from ['"](?:\.\/|\.\.\/)(breakthrough-methods|breakthrough-method-catalog|product-types|decision-types|coach-types|teach-types|product-kit|decisions|coaching|teaching|rule-check-types|rule-check|artifact-self-use|task-navigator-types|task-navigator|payment-webhooks|webhook-signature|task-methods|task-self-context|task-method-types|ai-usage|ai-usage-types|author-tests|guidance-types|guidance|goal-changes|experiences|experience-types|grounding-types|grounding|reply-evidence-schema|task-evidence|material-provenance|material-deletion-types|material-deletion|reply-reliability-types|reply-reliability|continuity-types|completion-backup|draft-preparation|draft-backup|draft-types|topics|topic-types|manuscripts|manuscript-types|skill-library|skill-library-types|skill-library-catalog|skill-import|workspace-index|workspace-index-types|store|model|service|experience-service|source-catalog|studio|studio-types|self-lifecycle|creation|capabilities|capability-types|market|market-access|market-payments|market-types|start-task|temporary-tasks|temporary-task-types|temporary-artifacts|temporary-artifact-types|long-report-types|long-reports)['"]/g,(_,key)=>`from './${key}.mjs'`);
  source=source.replace(/from ['"](?:\.\.?\/)+(?:lib\/)?i18n\/([\w-]+)['"]/g,"from './i18n-$1.mjs'");if(file.startsWith('lib/i18n/'))source=source.replace(/from ['"]\.\/([\w-]+)['"]/g,"from './i18n-$1.mjs'");
  if(file==='lib/i18n/locale-messages.ts')source=source.replace(/import\('\.\/(locales|admission|teaching|tutoring|saved-library|learning-path|teaching-inbox|skill-release|roster-curation|teaching-plan|catalogue-read|student-workspace|method-delivery|work-growth|operations|experience|market|batch1|batch2|batch34|batch59)\/([\w-]+)'\)/g,"import('./i18n-$1-$2.mjs')");
  writeFileSync(join(dir,name+'.mjs'),ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
 }
 const service=await import(pathToFileURL(join(dir,'service.mjs')).href);const model=await import(pathToFileURL(join(dir,'model.mjs')).href);const store=await import(pathToFileURL(join(dir,'store.mjs')).href);
 let currentOwner=owner;const env={DB:db,OPENAI_MODEL:'synthetic-test-model'};let currentCaller=caller;
 async function call(method,path,body,options={}){const url=new URL('https://island.test/api'+path);const ctx={db,owner:options.owner??currentOwner,env,caller:options.caller??currentCaller,lifecycleHeader:options.lifecycleHeader,...(options.ruleSources??ruleSources)?{ruleSources:options.ruleSources??ruleSources}:{}};return service.dispatch(ctx,method,url.pathname.replace(/^\/api/,'')||'/',body,url);}
 // The HTTP boundary imports only a per-instance test binding, not globals shared
 // with other hosts. User/header and same-origin logic remains the real route.
 writeFileSync(join(dir,'test-boundaries.mjs'),'export const env={};export let caller;export let ruleSources;export let dispatchActual;export function set(e,c,d,r){Object.assign(env,e);caller=c;dispatchActual=d;ruleSources=r;}export const dispatch=(ctx,...args)=>dispatchActual({...ctx,caller,ruleSources},...args);');
 const boundaries=await import(pathToFileURL(join(dir,'test-boundaries.mjs')).href);boundaries.set(env,currentCaller,service.dispatch,ruleSources);
 let routeSource=readFileSync(join(rootPath,'app/api/[[...path]]/route.ts'),'utf8').replace("import {handleUnified} from '../../../lib/server/unified';","/* Unified workspace (/api/v2) is tested by scripts/b34 with its own host. */ const handleUnified=async()=>new Response(JSON.stringify({data:null,error:{code:'NOT_FOUND',message:'unified API is not loaded in this host'}}),{status:501});").replaceAll("from '../../../lib/server/payment-webhooks'","from './payment-webhooks.mjs'").replace(/import\s*\{\s*env\s*\}\s*from\s*['"]cloudflare:workers['"];?/,'import {env} from "./test-boundaries.mjs";').replace(/import\s*\{\s*dispatch\s*\}\s*from\s*['"]\.\.\/\.\.\/\.\.\/lib\/server\/service['"];?/,'import {dispatch} from "./test-boundaries.mjs";').replace(/from ['"]\.\.\/\.\.\/\.\.\/lib\/server\/store['"]/g,'from "./store.mjs"').replace(/from ['"]\.\.\/\.\.\/\.\.\/lib\/i18n\/([\w-]+)['"]/g,"from './i18n-$1.mjs'");
 writeFileSync(join(dir,'route.mjs'),ts.transpileModule(routeSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);const route=await import(pathToFileURL(join(dir,'route.mjs')).href);
 async function http(method,path,body,options={}){const headers={'content-type':'application/json',origin:'https://island.test',...options.headers};const own=options.owner===undefined?currentOwner:options.owner;if(own)headers['oai-authenticated-user-id']=own;return route[method](new Request('https://island.test/api'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}));}
 return {rootPath,dir,sql,db,env,service,model,store,call,http,faults,get owner(){return currentOwner;},setOwner(v){currentOwner=v;},setCaller(v){currentCaller=v;boundaries.set(env,v,service.dispatch,ruleSources);},cleanup(){sql.close();rmSync(dir,{recursive:true,force:true});}};
}
