// Reproducible development evidence. Synthetic providers never count as humans or as model-quality benchmarks.
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'../..'),results=[],logDir=resolve(root,'../batch59-check-logs');mkdirSync(logDir,{recursive:true});
const retry=process.argv.includes('--retry-failed'),previous=retry?JSON.parse(readFileSync(root+'/docs/releases/2026-11-20-batch59-checks.json','utf8')):null;
const rerun=new Set((process.argv.find(a=>a.startsWith('--rerun='))??'').slice('--rerun='.length).split(',').filter(Boolean));
const scripts=[
 'batch59/source-api-test.mjs','batch59/exploration-api-test.mjs','batch59/source-exploration-backup-test.mjs','batch59/component-test.mjs','batch59/i18n-test.mjs','batch59/interrupted-cost-test.mjs','batch2/start-draft-ui-test.mjs',
 'batch1/task-materials-api-test.mjs','batch1/task-materials-ui-test.mjs','batch1/backup-continuity-test.mjs','batch1/chat-recovery-test.mjs',
 'batch34/continuity-api-test.mjs','batch34/ui-test.mjs',
 'b50/creator-intake-test.mjs','b51/quality-test.mjs','b37/d3-share-test.mjs','b43/teach-accept-test.mjs','b55/teaching-inbox-test.mjs',
 'b34/explore-test.mjs','b34/explore-selves-test.mjs','m25/professional-evidence-test.mjs','m25/professional-evidence-agent-test.mjs',
 'm26/file-export-test.mjs','batch59/export-test.mjs','b18/access-policy-test.mjs','m25/release-assets-test.mjs','batch59/asset-encoding-test.mjs',
];
for(const script of scripts){const old=previous?.results.find(r=>r.script===script);if(retry&&old?.status==='passed'&&script!=='batch59/i18n-test.mjs'&&!rerun.has(script)){results.push({...old,validatedAt:old.validatedAt??previous.generatedAt});continue;}const start=Date.now(),r=spawnSync(process.execPath,['scripts/'+script],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});const output=r.stdout+'\n'+r.stderr;const file=script.replaceAll('/','_')+'.log';writeFileSync(logDir+'/'+file,output);let detail=null;try{detail=JSON.parse(r.stdout.trim());}catch{}results.push({script,status:r.status===0?'passed':'failed',exitCode:r.status,ms:Date.now()-start,validatedAt:new Date().toISOString(),log:file,detail});console.log(script+': '+results.at(-1).status);if(r.status!==0)console.log(output.slice(-3000));}
const sources=['lib/server/unified/workspace-exploration.ts','lib/server/unified/workspace-source-status.ts','lib/server/unified/explore.ts','lib/server/unified/explore-selves.ts','lib/server/unified/account.ts','lib/unified/operations.ts','lib/pdf-export.ts','lib/file-export.ts','lib/export-font-manifest.json','lib/unified/table-grid.ts','lib/unified/learning-evidence.ts','lib/i18n/cat-batch59.ts','components/unified/u-shell.tsx','components/unified/u-table-editor.tsx','components/unified/u-workspace-exploration.tsx','components/unified/u-student-chat.tsx','components/unified/u-guide.tsx','components/products/workspace-start.tsx','components/products/workspace-shell.css','scripts/compact-release-assets.mjs','scripts/retain-release-assets.mjs','scripts/capture-release-assets.py','scripts/run-framework.mjs','package.json','pnpm-lock.yaml'];
const sourceHashes=Object.fromEntries(sources.map(f=>[f,createHash('sha256').update(readFileSync(root+'/'+f)).digest('hex')]));
const report={kind:'development_release_candidate',baseline:'875a8d09a4bd4bc8979c5cb7e3fb6302703081e0',generatedAt:new Date().toISOString(),passed:results.every(r=>r.status==='passed'),results,sourceHashes,limitations:{realHumanAcceptance:'pending_per_user',realModelQualityAndStrongSubstituteBlindComparison:'not_run',nativeSpeakerAcceptance:'not_run',physicalPhoneAndScreenReader:'not_run'},realProviderCalls:0,productionTestWrites:0};
mkdirSync(root+'/docs/releases',{recursive:true});writeFileSync(root+'/docs/releases/2026-11-20-batch59-checks.json',JSON.stringify(report,null,2));process.exitCode=report.passed?0:1;
