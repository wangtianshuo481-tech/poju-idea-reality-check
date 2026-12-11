import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

const h=await createIslandHost({owner:'a4-backup-synthetic',caller:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({reply:'字'.repeat(1201),sourceIds:[]})}]}]})});
try {
    const self=(await h.call('POST','/selves',{generation:1,operationId:crypto.randomUUID(),idea:'合成备份分身'})).self;
    const run=(await h.call('POST','/runs',{generation:1,operationId:crypto.randomUUID(),selfId:self.id,baseVersion:self.version,kind:'talk',text:'原输入保留',materialIds:[],capabilityPolicy:'none'})).run;
    assert.equal(run.error.code,'reply_too_long');
    const backup=await h.call('GET','/export'),verified=await verifyIslandBackup(backup);
    assert.equal(verified.passed,true);
    assert.ok(backup.data.runs.some(value=>value.id===run.id&&value.error?.code==='reply_too_long'));
    console.log(JSON.stringify({passed:true,recoveryChecks:verified.checks,diagnosticCode:'reply_too_long',scope:'actual isolated current-version export and restore validation',realProviderCalls:0,productionWrites:0}));
} finally { h.cleanup(); }
