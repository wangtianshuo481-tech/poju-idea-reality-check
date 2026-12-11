import assert from 'node:assert/strict';
import { serviceRecoveryFixture } from './service-recovery-fixture.mjs';

const {host, accounts, request, task, calls} = await serviceRecoveryFixture();
const {sha256} = await import('../../lib/server/unified/db.ts');
const issues = '/operations/service-issues';
const get = (owner, path) => request(owner, 'GET', path);
const post = (owner, path, body, key) => request(owner, 'POST', path, body, {idem:key});
const mockCalls = calls();
const executionCounts = () => host.sql.prepare('SELECT (SELECT COUNT(*) FROM island_ai_calls) AS providerCalls, (SELECT COUNT(*) FROM u_ledger) AS ledger, (SELECT COUNT(*) FROM u_jobs) AS jobs').get();
const beforeTracking = executionCounts();
const unknown = accounts.unknown;
let checks = 0;
function eq(actual, expected, label) { assert.deepEqual(actual, expected, label); checks++; }
function ok(value, label) { assert.ok(value, label); checks++; }
async function receipt(owner, key, body) {
  const query = new URLSearchParams({ method:'POST', path:issues, key, requestHash:await sha256(body) });
  return get(owner, '/operations/receipt?' + query);
}
try {
  const access = (await get(accounts.denied, '/health')).model.access;
  eq(access.allowed, false, 'the account without a trial cannot generate');
  eq(access.canClaim, false, 'all trial slots are occupied');
  const offline = (await get(accounts.offline, '/health')).model;
  eq([offline.configured, offline.access.allowed], [false, true], 'the service fault is separate from trial eligibility');
  const before = await get(unknown, '/usage/overview');
  eq(before.access.counts.unknown, 1, 'the previous synthetic call had no usage receipt');
  ok(before.totals.unknown > 0 && before.totals.spent === 0, 'unknown spend stays reserved');

  const denied = await post(accounts.denied, issues, {reason:'access_blocked'}, 'fixture-denied-service');
  eq((await get(accounts.denied, issues + '/' + denied.id)).reason, 'access_blocked', 'an unentitled account can record its blocker');
  const inactive = await post(accounts.offline, issues, {reason:'service_unavailable'}, 'fixture-unconfigured-service');
  eq((await get(accounts.offline, issues + '/' + inactive.id)).reason, 'service_unavailable', 'reporting an unavailable model does not require a model');

  const key = 'fixture-unconfirmed-service';
  const body = {reason:'usage_unconfirmed', thread:task.thread, note:'请核对这项合成任务的用量记录。'};
  eq((await receipt(unknown, key, body)).state, 'not_found', 'no receipt is claimed before submission');
  const recorded = await post(unknown, issues, body, key);
  ok(recorded.id, 'a write returns the identifier of the actual record');
  const confirmation = await receipt(unknown, key, body);
  eq([confirmation.state, confirmation.status, confirmation.serviceIssueId], ['recorded',200,recorded.id], 'the matching receipt links to the exact recorded issue');
  eq(await post(unknown, issues, body, key), recorded, 'a retried original submission is idempotent');
  const list = await get(unknown, issues + '?offset=0');
  eq(list.items.map(i=>i.id), [recorded.id], 'there is exactly one issue in this account');
  const detail = await get(unknown, issues + '/' + recorded.id);
  eq([detail.status,detail.reason,detail.note,detail.thread], ['open',body.reason,body.note,task.thread], 'the initial issue is visible with its own source');
  eq(detail.review, null, 'a record is not evidence of a completed review');
  eq((await receipt(accounts.offline,key,body)).state, 'not_found', 'another account cannot use the receipt');
  eq((await host.http('GET', issues + '/' + recorded.id, undefined, {owner:accounts.offline})).status,404, 'another account cannot read the issue');
  eq((await host.http('POST', issues, body, {owner:unknown,demo:true,idem:'fixture-demo-refusal'})).body.error.code, 'DEMO_ONLY', 'demo space cannot submit a real record');

  const queue = await get(unknown, '/operations?category=service');
  ok(queue.items.some(i=>i.id===recorded.id), 'the owner can track the original item in the service queue');
  const reviewPath = '/operations/service/' + recorded.id + '/review';
  const working = {version:detail.reviewVersion,sourceToken:detail.sourceToken,status:'working',note:'进行合成核对，保留用量占用。'};
  await post(unknown,reviewPath,working,'start-service-review');
  const w = await get(unknown,issues + '/' + recorded.id);
  eq(w.status,'working','review progress is visible in the original request');
  const completed = {...working,version:w.reviewVersion,sourceToken:w.sourceToken,status:'reviewed',note:'已核对本次问题记录，账务状态另行处理。'};
  await post(unknown,reviewPath,completed,'complete-service-review');
  const final = await get(unknown,issues + '/' + recorded.id);
  eq([final.status,final.review.note],['reviewed',completed.note],'review completion and its actual note are visible');
  const after = await get(unknown,'/usage/overview');
  eq([after.access.allowed,after.access.counts.unknown,after.totals.unknown,after.totals.spent],[false,before.access.counts.unknown,before.totals.unknown,before.totals.spent],'review bookkeeping cannot release a financial hold or restore eligibility');
  await Promise.all([get(unknown,'/health'),get(unknown,issues),get(unknown,'/usage/tasks?month=2026-11'),receipt(unknown,key,body)]);
  eq(calls(),mockCalls,'no further synthetic calls are dispatched');
  eq(executionCounts(),beforeTracking,'service submissions, reviews, receipt checks and refreshes create no jobs, provider calls or usage entries');
  console.log(JSON.stringify({checks,syntheticCalls:calls(),realProviderCalls:0,productionWrites:0}));
} finally { host.cleanup(); }
