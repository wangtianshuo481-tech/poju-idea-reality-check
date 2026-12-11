import { createUnifiedHost, reply } from '../b34/unified-host.mjs';

// Three distinct synthetic accounts: closed access, eligible but no model, and a
// dispatched model request that returned without usage. They share no task data.
export async function serviceRecoveryFixture() {
  const now = Date.parse('2026-11-20T04:00:00Z');
  const host = await createUnifiedHost({ owner: 'operator', clock: { now: () => now } });
  const accounts = { denied: 'no-access', offline: 'eligible', unknown: 'unsettled' };
  host.state.env.ISLAND_ALLOWED_ACCOUNTS = ['operator', ...Object.values(accounts)].join(',');
  host.state.env.pojuai = 'synthetic';
  let calls = 0;
  const request = (owner, method, path, body, options = {}) => host.ok(method, path, body, {
    owner, ...(owner === accounts.offline ? { env: { pojuai: '' } } : {}), ...options,
  });
  try {
    const price = { model:'synthetic-test-model', currency:'USD', inputPerMillion:750000, cachedInputPerMillion:75000, outputPerMillion:4500000, searchPerCall:null, source:'Synthetic fixture', checkedOn:'2026-11-20' };
    await host.ok('PUT', '/settings/budget', { version:0, config:{version:0, currency:'USD', runLimit:100000, monthlyLimit:5000000, updatedAt:null, prices:[price]} });
    // Exhaust only the two admission slots. The uninvited account cannot claim a trial.
    const policy = { enabled:true, rounds:2, days:7, members:2, memberLimit:100000, poolLimit:500000 };
    await host.ok('PUT', '/usage/program', {version:0, policy}, {idem:'fixture-policy'});
    for (const owner of [accounts.offline, accounts.unknown]) {
      await host.ok('POST', '/usage/trial', {}, {owner, idem:'claim-' + owner});
    }
    host.setDeps({ caller:async () => {
      calls++;
      const response = reply({ mode:'explain', explanation:'合成答复。', nextAction:'核对记录。', checkQuestion:'', citations:[], action:'finish', args:{kind:null,query:'',sourceId:''}, deliverables:[] });
      delete response.usage;
      return response;
    }});
    const task = await request(accounts.unknown, 'POST', '/workspace/start', {text:'整理合成的项目会议行动清单。'}, {idem:'simulate-incomplete-provider-usage'});
    await host.drain();
    // Health counts an injected caller as a configured provider, even without a key.
    // Remove the one-shot seed caller before reviewing the model-unavailable account.
    host.setDeps({ caller: undefined });
    return {host, accounts, request, task, calls:() => calls};
  } catch (error) { host.cleanup(); throw error; }
}
