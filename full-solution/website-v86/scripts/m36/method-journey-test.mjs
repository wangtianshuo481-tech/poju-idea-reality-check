import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createUnifiedHost, reply } from '../b34/unified-host.mjs';

const owner = 'method-reviewer';
const host = await createUnifiedHost({ owner });
const calls = [];
let revokeDuringCall;
let checks = 0;
function equal(actual, expected, label) { assert.deepEqual(actual, expected, label); checks++; }
function check(value, label) { assert.ok(value, label); checks++; }
const get = path => host.ok('GET', path);
const post = (path, body, idem) => host.ok('POST', path, body, { idem });
const pin = ({ kind, id, revision }) => ({ kind, id, revision });
const taskPath = id => '/workspace/conversations/' + id;
const previewPath = (path, method) => path + '/' + method.kind + '/' + encodeURIComponent(method.id) + '?revision=' + encodeURIComponent(method.revision);
async function configure(h) {
  h.state.env.pojuai = 'synthetic';
  h.state.env.ISLAND_ALLOWED_ACCOUNTS = h.state.owner;
  const price = { model: 'synthetic-test-model', currency: 'USD', inputPerMillion: 750000, cachedInputPerMillion: null, outputPerMillion: 4500000, searchPerCall: null, source: 'Synthetic fixture', checkedOn: '2026-11-20' };
  await h.ok('PUT', '/settings/budget', { version: 0, config: { version: 0, currency: 'USD', runLimit: 100000, monthlyLimit: 10000000, updatedAt: null, prices: [price] } });
}
function hook(h, log) {
  h.setDeps({ caller: async request => {
    const input = JSON.parse(request.input.at(-1).content);
    log.push({ input, role: request.input[0].content });
    if (revokeDuringCall) await revokeDuringCall();
    const text = input.taskMethod ? '验收专用方法派生成果：' + input.taskMethod.title : '原始会议纪要，负责人待核对。';
    return reply({ mode: 'explain', explanation: text, nextAction: '核对负责人。', checkQuestion: '', citations: [], action: 'finish', args: { kind: null, query: '', sourceId: '' }, deliverables: [{ kind: 'summary', title: '本周会议', body: text }] });
  } });
}
async function ask(path, text, key) {
  const turn = await post(path, {text, profileVersion: 0}, key);
  await host.drain();
  return { ...turn, artifact: path + '/' + turn.messageId + '/artifacts/0' };
}
async function privateSkill(account, suffix) {
  const sample = JSON.parse(await readFile(new URL('../../examples/unified/sample-guidance-skill.json', import.meta.url), 'utf8'));
  const title = '企业内部会议验收方法' + suffix;
  const created = await host.ok('POST', '/skills/drafts', { from: 'blank', title }, { owner: account, idem: 'create-' + suffix });
  const id = 'published-method-' + suffix;
  const guidance = { ...sample, is_demo: false, skill_id: created.skillId, version: '1.0.0', title, description: '会议纪要的负责人和交付物核对。', materials: [] };
  const digest = createHash('sha256').update(JSON.stringify(guidance)).digest('hex');
  const at = new Date().toISOString();
  const version = { skillId: created.skillId, version: guidance.version, title, guidance, contentHash: digest, state: 'published', publishedAt: at, testRunIds: [], withdrawn: null, disabled: null, changelog: '验收版本', system: false, demo: false, visibility: 'private' };
  host.sql.prepare('INSERT INTO u_records (owner,kind,id,parent_id,state,created_at,updated_at,data) VALUES (?,?,?,?,?,?,?,?)').run(account, 'skill_version', id, created.skillId, 'published', at, at, JSON.stringify(version));
  host.sql.prepare("UPDATE u_records SET state='published',data=json_set(data,'$.latestVersionId',?,'$.state','published') WHERE owner=? AND kind='skill' AND id=?").run(id, account, created.skillId);
  return { id, title, guidance };
}

try {
  await configure(host);
  hook(host, calls);
  const goal = '请整理本周项目会议纪要，核对负责人和截止时间。';
  const started = await post('/workspace/start', { text: goal }, 'start-work-task');
  await host.drain();
  const path = taskPath(started.thread);
  const endpoint = path + '/methods';
  const original = path + '/' + started.messageId + '/artifacts/0';
  const originalBody = (await get(original)).body;
  equal(calls.length, 1, 'one initial generation');
  check(!calls[0].input.taskMethod, 'starting a new task never silently applies a method');
  check(calls[0].role.includes('通用任务助手') && !calls[0].role.includes('你是升学 Agent'), 'a general work task receives a neutral role');
  const offered = await get(endpoint);
  equal(offered.selected, null, 'viewing recommendations is separate from authorizing a method');
  const option = offered.options.find(o => o.id === 'meeting-followup');
  check(option?.matched && !!option.reason, 'meeting notes match the catalog method with a reason');
  equal(calls.length, 1, 'listing recommended methods does not use the model');
  const preview = (await get(previewPath(endpoint, option))).method;
  equal(pin(preview), pin(option), 'users preview the exact revision before authorizing it');
  check(preview.steps.length > 0 && preview.criteria.length > 0, 'the preview shows actual steps and criteria');
  equal((await get(endpoint)).selected, null, 'reading method details does not grant model access');
  check((await host.http('GET', previewPath(endpoint, { ...option, revision: 'noncurrent-revision' }))).status >= 400, 'an unknown preview revision is refused');
  check((await host.http('GET', previewPath(endpoint, option), undefined, { owner: 'different-account' })).status >= 400, 'preview also checks task ownership');
  await ask(path, '先保留原始的纪要内容。', 'recommendation-view-only');
  check(!calls.at(-1).input.taskMethod, 'viewing a recommendation never passes its steps to a later turn');
  const forged = { action: 'select', version: offered.version, method: { ...pin(option), revision: 'noncurrent-revision' } };
  check((await host.http('POST', endpoint, forged, { idem: 'forged-revision' })).status >= 400, 'the backend rejects an unknown method revision');
  equal((await get(endpoint)).selected, null, 'invalid revision grants no authority');
  check((await host.http('GET', endpoint, undefined, { owner: 'different-account' })).status >= 400, 'another account cannot inspect a task recommendation panel');
  check((await host.http('GET', endpoint, undefined, { demo: true })).status >= 400, 'the demo space cannot access selections from the real space');
  const selection = { action: 'select', version: offered.version, method: pin(option) };
  const accepted = await post(endpoint, selection, 'select-once');
  equal(await post(endpoint, selection, 'select-once'), accepted, 'a lost confirmation can be replayed without selecting twice');
  const selected = await get(endpoint);
  equal(pin(selected.selected), pin(option), 'the exact revision is selected');
  equal((await get(original)).body, originalBody, 'confirming leaves the original task output intact');
  equal(calls.length, 2, 'confirming a method alone does not spend a model call');
  equal((await host.http('POST', endpoint, { action: 'remove', version: offered.version }, { idem: 'stale-remove' })).status, 409, 'an old browser tab cannot remove the newer choice');

  const withMethod = await ask(path, '按刚确认的方法整理会议纪要。', 'method-applied');
  const applied = calls.at(-1).input;
  equal(pin(applied.taskMethod), pin(option), 'the worker consumed the confirmed catalog revision');
  const { guideMethod } = await import('../../lib/unified/guide-methods.ts');
  const source = guideMethod(option.id, 'zh');
  equal(applied.taskMethod.steps, source.steps, 'steps come from the actual version');
  equal(applied.taskMethod.criteria, source.criteria, 'evaluation criteria come from the actual version');
  check(applied.previous.some(turn => turn.question === goal), 'the task keeps its original goal');
  check((await get(withMethod.artifact)).body.includes('验收专用方法派生成果'), 'the derived work is visible in its own task');
  equal(pin((await get(endpoint)).selected), pin(option), 'reopening the task recovers its explicit selection');

  const backup = await get('/account/export');
  const restored = await createUnifiedHost({ owner: 'restored-workspace' });
  try {
    equal((await restored.ok('POST', '/account/import-preview', backup)).problems, [], 'the archive is valid');
    await restored.ok('POST', '/account/import', { confirm: true, export: backup });
    equal((await restored.ok('GET', endpoint)).selected, null, 'restoring an archive cannot reauthorize a method');
    equal((await restored.http('GET', withMethod.artifact)).status, 409, 'restoring cannot expose method-derived work');
  } finally { restored.cleanup(); }

  revokeDuringCall = async () => {
    revokeDuringCall = null;
    await post(endpoint, { action: 'remove', version: selected.version }, 'withdraw-method');
  };
  const raced = await ask(path, '请继续用同一方法检查。', 'in-flight-revocation');
  const history = (await get(path)).messages;
  const cancelled = history.find(m => m.id === raced.messageId);
  check(cancelled && cancelled.state !== 'ready' && cancelled.deliverables.length === 0, 'a withdrawal during generation blocks the result');
  equal((await get(endpoint)).selected, null, 'the method is withdrawn');
  equal((await host.http('GET', withMethod.artifact)).status, 200, 'removing a future method choice keeps the legally sourced artifact readable');
  check((await get(withMethod.artifact)).body.includes('验收专用方法派生成果'), 'removing the choice retains the original method-derived text');
  equal((await get(original)).body, originalBody, 'withdrawal retains independent work');
  await ask(path, '继续整理未决事项。', 'continue-after-withdrawal');
  check(!calls.at(-1).input.taskMethod, 'later turns receive no withdrawn method');
  check(!JSON.stringify(calls.at(-1).input.previous).includes('验收专用方法派生成果'), 'the model cannot recover withdrawn output through history');

  const fresh = await get(endpoint);
  await post(endpoint, { action: 'select', version: fresh.version, method: pin(option) }, 'reconfirm-same-version');
  equal((await host.http('GET', withMethod.artifact)).status, 200, 'reconfirming the same fixed method keeps the legally sourced historical artifact readable');
  equal((await get(original)).body, originalBody, 'fresh confirmation still preserves unrelated work');

  const lab = await post('/workspace/start', { text: '帮我起草一封给导师的研究室联系邮件。' }, 'targeted-outreach');
  await host.drain();
  check((await get(taskPath(lab.thread) + '/methods')).options.some(o => o.id === 'lab-outreach' && o.matched), 'different goals lead to different recommendations');
  const own = await privateSkill(owner, 'own');
  const alien = await privateSkill('different-account', 'private');
  const options = await get(endpoint);
  const self = options.options.find(o => o.kind === 'owned' && o.id === own.id);
  check(self, 'the current account may choose its private published method');
  check(!JSON.stringify(options).includes(alien.title), 'foreign private method metadata is never listed');
  const deniedPreview = await host.http('GET', previewPath(endpoint, { ...self, id: alien.id }));
  check(deniedPreview.status >= 400 && !JSON.stringify(deniedPreview.body).includes(alien.title), 'a copied private method preview reveals no foreign contents');
  const privatePreview = (await get(previewPath(endpoint, self))).method;
  equal(privatePreview.steps[0], own.guidance.steps[0].instruction, 'a private preview uses the frozen author-version instructions');
  check(!('tests' in privatePreview) && !('materials' in privatePreview) && !('permissions' in privatePreview), 'a preview includes only the method, without lessons, materials or tool permissions');
  check((await host.http('POST', endpoint, { action: 'select', version: options.version, method: { ...pin(self), id: alien.id } }, { idem: 'cross-owner-method' })).status >= 400, 'a copied method ID cannot cross ownership boundaries');
  await post(endpoint, {action:'select', version:options.version, method:pin(self)}, 'select-private');
  const ownOutput = await ask(path, '按本人方法修改。', 'use-private-method');
  equal(calls.at(-1).input.taskMethod.title, own.title, 'the author-selected private method reaches the worker');
  equal(calls.at(-1).input.taskMethod.steps[0], own.guidance.steps[0].instruction, 'the private method steps are read from its fixed revision');
  const ownOriginal=await get(ownOutput.artifact),privateManual='PRIVATE-OWNED-METHOD-MANUAL-SENTINEL';
  await post(ownOutput.artifact+'/revisions',{baseVersion:0,originHash:ownOriginal.originHash,title:ownOriginal.title,body:ownOriginal.body+'\n'+privateManual},'save-private-method-manual');
  await host.ok('POST', '/skill-versions/' + own.id + '/withdraw', { reason: '合成验收：作者撤回版本。' });
  equal((await host.http('GET', ownOutput.artifact)).status, 409, 'an author withdrawal invalidates dependent work');
  for(const suffix of ['/revisions','/revisions/0','/revisions/1','/export-snapshot?revision=1']){
    const blocked=await host.http('GET',ownOutput.artifact+suffix);
    equal(blocked.status,409,'actual source withdrawal still blocks private method history/export '+suffix);
    check(!JSON.stringify(blocked.body).includes(privateManual),'a source withdrawal refusal exposes no private manual text');
  }
  check((await host.http('GET', previewPath(endpoint, self))).status >= 400, 'an author withdrawal makes archived method details unavailable');
  check(!(await get(endpoint)).options.some(o => o.id === self.id), 'withdrawn methods disappear from candidates');
  console.log(JSON.stringify({ checks, syntheticCalls: calls.length, productionWrites: 0, realModelCalls: 0 }));
} finally { host.cleanup(); }
