import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
const checks=[
 ['types',['node_modules/typescript/bin/tsc','--noEmit','--pretty','false']],
 ['three-agents',['scripts/growth/three-agents-test.mjs']],
 ['contracts',['scripts/growth/contracts-test.mjs']],
 ['access',['scripts/b18/access-policy-test.mjs']],
 ['languages',['scripts/b33/i18n-test.mjs']],
 ['agent-regression',['scripts/m22/student-agent-test.mjs']],
 ['method-regression',['scripts/b12/task-method-continuity-test.mjs']],
 ['artifact-regression',['scripts/m24/workspace-artifacts-test.mjs']],
];
mkdirSync('outputs/growth-release',{recursive:true});
mkdirSync('docs/evidence/growth-20261121',{recursive:true});
const results=[];
for(const [name,args] of checks){
 const result=spawnSync(process.execPath,args,{encoding:'utf8',maxBuffer:8*1024*1024,timeout:180000});
 const output=(result.stdout??'')+(result.stderr??'');
 writeFileSync('outputs/growth-release/'+name+'.log',output);
 results.push({name,command:['node',...args],exitCode:result.status,passed:result.status===0,output:output.trim().slice(-12000)});
 writeFileSync('docs/evidence/growth-20261121/checks.json',JSON.stringify({checkedAt:new Date().toISOString(),scope:'Real routes and isolated SQLite with synthetic model/network boundaries; no paid production model or payment transaction.',results},null,2)+'\n');
 console.log(name+': '+(result.status===0?'passed':'FAILED')+(output.trim()?' · '+output.trim().split('\n').at(-1).slice(0,450):''));
 if(result.status!==0){console.error(output.slice(-3000));process.exit(result.status??1);}
}
