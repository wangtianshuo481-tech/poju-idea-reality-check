import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { createIslandHost } from '../../scripts/island-test-host.mjs';

// Real HTTP handlers, production dispatcher, and isolated SQLite. Only identity
// and provider are synthetic. No external fetch, real model, or production write.
let checks = 0, providerCalls = 0;
const eq = (a, b, message) => { assert.deepEqual(a, b, message); checks++; };
const ok = (value, message) => { assert.ok(value, message); checks++; };
const op = () => crypto.randomUUID();
const supplied = [];
const h = await createIslandHost({ owner: 'skill-execution-synthetic-owner', caller: async body => {
  providerCalls++;
  if (body.tools) {
    supplied.push({ searchQuery: body.input[1].content, body });
    return { status: 'completed', output: [
      { type: 'web_search_call', status: 'completed' },
      { type: 'message', content: [{ type: 'output_text', text: '合成公开材料摘要，不是真实搜索证据。', annotations: [{ type: 'url_citation', url: 'https://example.org/synthetic-public-source', title: '合成公开来源' }] }] }
    ], usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } };
  }
  const context = JSON.parse(body.input[1].content);
  supplied.push(context);
  const synthetic = body.text?.format?.name === 'island_chat_reply_v4' ? {
    blocks:[{kind:'paragraph',text:'合成回应：请核对依据与未知。',sourceIds:[],segmentIds:[]}],nextActions:[]
  } : {
    sceneNote: '合成技能路由检查，不是真实模型语义。',
    beats: [{ actorId: context.actors[0].id, action: 'look', target: 'window', line: '合成回应：请核对依据与未知。', reason: '检查已选方法的范围', sourceIds: [] }]
  };
  return { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(synthetic) }] }], usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } };
} });

async function request(method, path, body, expected = 200, options) {
  const response = await h.http(method, path, body, options);
  const value = await response.json();
  eq(response.status, expected, `${method} ${path}: ${JSON.stringify(value.error || {})}`);
  return value;
}
const world = () => request('GET', '/world');
async function current(selfId) { const w = await world(); return { self: w.selves.find(x => x.id === selfId), workspace: w.workspaces.find(x => x.selfId === selfId) }; }
function workspaceFields(w) { const { id, selfId, version, createdAt, updatedAt, profileSnapshot, ...fields } = w; return fields; }
async function patch(selfId, changes, operationId = op()) {
  const { self, workspace } = await current(selfId);
  const body = { generation: 1, operationId, baseVersion: workspace.version, baseSelfVersion: self.version, ...workspaceFields(workspace), ...changes };
  return { result: await request('PATCH', `/workspaces/${workspace.id}`, body), body, workspaceId: workspace.id };
}
async function make(label, skills) {
  return request('POST', '/workspaces', { generation: 1, operationId: op(), profileId: null, profileVersion: null, name: label, idea: `${label}，纯合成构想。`, purpose: label,
    situationTags: [], situationText: `${label}：考虑不是决定，保留末尾否定。`, situationKind: 'imagined', publicTopics: [], publicKeywords: '', publicKeywordConsent: false,
    autoResearch: false, skills, customSkills: [], place: 'atelier', color: '#558DA1', outfit: 'everyday' });
}
async function speak(selfId, skillId, materialIds = [], expected = 200, operationId = op()) {
  const { self } = await current(selfId);
  const body = { generation: 1, operationId, selfId, baseVersion: self.version, kind: 'talk', text: `合成技能检查：${skillId}。只是考虑，不是决定。`, materialIds, skillId };
  return { result: await request('POST', '/runs', body, expected), body };
}
async function finish(run) { const r = await request('POST', `/runs/${run.id}/advance`, { generation: 1, operationId: op(), expectedIndex: 0 }); eq(r.run.status, 'completed', 'explicit advance commits the isolated reply'); }

try {
  const { SKILL_CATALOG, DEFAULT_SKILLS, MAX_ENABLED_SKILLS } = await import(pathToFileURL(join(h.dir, 'studio-types.mjs')).href);
  const available = SKILL_CATALOG.filter(s => s.available), talk = available.filter(s => s.action === 'talk');
  const allIds = available.map(s => s.id), materialSkills = ['source-check', 'paper-critique', 'source-quality', 'fact-extract'];
  eq(available.length, 27, '27 actual available catalogue entries');
  eq(talk.length, 24, '24 model methods plus research/history/memory');
  eq(MAX_ENABLED_SKILLS, 33, 'all available entries plus six owner methods');
  eq(new Set(allIds).size, allIds.length, 'catalogue IDs are stable and unique');
  for (const s of talk) {
    ok(Array.isArray(s.steps) && s.steps.length >= 2 && s.steps.every(x => typeof x === 'string' && x.trim()), `${s.id} has executable visible steps`);
    ok(s.starter?.trim() && s.inputHint?.trim() && s.group?.trim() && s.prompt?.trim(), `${s.id} has starter/input/group/procedure`);
  }
  eq(materialSkills.sort(), talk.filter(s => s.needsSelectedMaterial).map(s => s.id).sort(), 'all material-required methods are explicit');
  const { self: A, workspace: originalA } = await make('A_ONLY_CONTEXT', ['situation', 'history']);
  const { self: B } = await make('B_PRIVATE_CONTEXT_SENTINEL', DEFAULT_SKILLS);
  const { self: C } = await make('C_PRIVATE_CONTEXT_SENTINEL', DEFAULT_SKILLS);
  eq((await current(A.id)).workspace.skills, ['situation', 'history'], 'existing non-default selection is not silently expanded');
  for (const id of [B.id, C.id]) {
    const w = await current(id);
    await request('POST', `/workspaces/${w.workspace.id}/notes`, { generation: 1, operationId: op(), baseVersion: w.workspace.version, text: `${id === B.id ? 'B' : 'C'}_PRIVATE_NOTE_SENTINEL` });
  }
  const { material: materialA } = await request('POST', '/materials', { generation: 1, operationId: op(), selfId: A.id, title: 'A_SCOPE_MATERIAL', text: 'A合成原件：限制保留；不是本人经历，不承诺采用。', attitude: 'different', notes: 'A_ONLY_NOTES' });
  const { material: materialB } = await request('POST', '/materials', { generation: 1, operationId: op(), selfId: B.id, title: 'B_PRIVATE_MATERIAL_SENTINEL', text: 'B_PRIVATE_BODY_SENTINEL', attitude: 'reference' });
  const enabled = await patch(A.id, { skills: allIds });
  eq(enabled.result.workspace.skills, allIds, 'one explicit PATCH persists all 27 enabled entries, exceeding old18 cap');
  const v = enabled.result.workspace.version;
  const replay = await request('PATCH', `/workspaces/${enabled.workspaceId}`, enabled.body);
  eq(replay.workspace.version, v, 'same stable operation does not increment the workspace twice');
  const conflict = await request('PATCH', `/workspaces/${enabled.workspaceId}`, { ...enabled.body, purpose: 'same operation, changed content' }, 409);
  eq(conflict.error.code, 'operation_changed', 'same operation cannot mutate its binding');
  const stale = await request('PATCH', `/workspaces/${enabled.workspaceId}`, { ...enabled.body, operationId: op() }, 409);
  eq(stale.error.code, 'workspace_version', 'stale workspace/self versions cannot overwrite latest selection');
  eq((await current(B.id)).workspace.skills, DEFAULT_SKILLS, 'adding all to A does not alter B');
  eq((await current(C.id)).workspace.skills, DEFAULT_SKILLS, 'adding all to A does not alter C');

  for (const bad of ['unknown-tool', ...SKILL_CATALOG.filter(s => !s.available).map(s => s.id)]) {
    const before = providerCalls, { self, workspace } = await current(A.id);
    await request('PATCH', `/workspaces/${workspace.id}`, { generation: 1, operationId: op(), baseVersion: workspace.version, baseSelfVersion: self.version, ...workspaceFields(workspace), skills: ['situation', bad] }, 400);
    eq(providerCalls, before, `${bad} cannot execute by enable attempt`);
    eq((await current(A.id)).workspace.skills, allIds, `${bad} leaves prior selection unchanged`);
  }

  for (const s of talk) {
    if (s.needsSelectedMaterial) {
      const before = providerCalls, missing = await speak(A.id, s.id, [], 422);
      eq(missing.result.error.code, 'skill_material_required', `${s.id} requires selected source rather than pretending it was read`);
      eq(providerCalls, before, 'missing material reserves no model call');
    }
    const { result, body } = await speak(A.id, s.id, s.needsSelectedMaterial ? [materialA.id] : []);
    eq({ status: result.run.status, sceneNote: result.run.sceneNote }, { status: 'ready', sceneNote: '' }, `${s.id} passed the new text-only reply parser, not the nonempty-scene legacy mock`);
    const context = supplied.at(-1);
    eq(context.activeSkill.id, s.id, `${s.id} reaches actual provider request context`);
    eq(context.activeSkill.steps, s.steps, 'selected procedure steps are supplied exactly');
    eq(context.activeSkill.prompt, s.prompt, 'selected method prompt is supplied exactly');
    eq(context.actors.map(x => x.id), [A.id], 'only authorized actor is supplied');
    ok(!/B_PRIVATE_|C_PRIVATE_/.test(JSON.stringify(context)), 'other selves, notes and materials are not supplied');
    ok(context.workspace.skills.every(x => !Object.hasOwn(x, 'prompt') && !Object.hasOwn(x, 'steps')), 'enabled list does not duplicate every procedure into context');
    if (s.needsSelectedMaterial) {
      eq(context.materials.find(x => x.id === materialA.id)?.bodyProvided, true, 'explicit same-scope source body is actually supplied');
      eq(context.materials.find(x => x.id === materialA.id)?.attitude, 'different', 'negative attitude is preserved');
    }
    const calls = providerCalls;
    const same = await request('POST', '/runs', body);
    eq(same.run.id, result.run.id, 'stable run operation returns same run');
    eq(providerCalls, calls, 'replayed start does not call provider twice');
    await finish(result.run);
  }
  const beforeForeign = providerCalls;
  const foreign = await speak(A.id, 'source-check', [materialB.id], 403);
  eq(foreign.result.error.code, 'material_scope', 'another self material cannot satisfy requirement');
  eq(providerCalls, beforeForeign, 'unauthorized source does not reach provider');
  const authActor = (await current(A.id)).self;
  const authBody = { generation: 1, operationId: op(), selfId: A.id, baseVersion: authActor.version, kind: 'talk', text: '合成身份边界检查', materialIds: [], skillId: 'forecast' };
  const unauthenticated = await request('POST', '/runs', authBody, 401, { owner: null });
  eq(unauthenticated.error.code, 'authentication_required', 'real HTTP boundary rejects missing authenticated identity');
  const anotherOwner = await request('POST', '/runs', { ...authBody, operationId: op() }, 404, { owner: 'different-authenticated-synthetic-owner' });
  eq(anotherOwner.error.code, 'not_found', 'another authenticated owner cannot dispatch A skill');
  const crossOrigin = await request('POST', '/runs', { ...authBody, operationId: op() }, 403, { headers: { origin: 'https://foreign.test', 'sec-fetch-site': 'cross-site' } });
  eq(crossOrigin.error.code, 'origin_denied', 'normal skill action still requires same-origin request');
  eq(providerCalls, beforeForeign, 'auth/origin failures make zero provider calls');
  const removed = await patch(A.id, { skills: allIds.filter(id => id !== 'forecast') });
  ok(!removed.result.workspace.skills.includes('forecast'), 'individual removal remains available after bulk add');
  const beforeRemoved = providerCalls, rejected = await speak(A.id, 'forecast', [], 403);
  eq(rejected.result.error.code, 'skill_not_enabled', 'removed method cannot run');
  eq(providerCalls, beforeRemoved, 'removed method cannot make provider call');
  eq((await current(A.id)).workspace.skills, allIds.filter(id => id !== 'forecast'), 'refresh does not re-enable removed method');

  const customSkills = Array.from({ length: 6 }, (_, i) => ({ id: `user-isolated-${i}`, name: `本人方法${i}`, description: `合成方法${i}`, instructions: '先听原话，再只问一个可拒绝的问题。' }));
  const allAndCustom = [...allIds, ...customSkills.map(s => s.id)];
  const complete = await patch(A.id, { skills: allAndCustom, customSkills });
  eq(complete.result.workspace.skills.length, MAX_ENABLED_SKILLS, 'all27 plus six owner methods fit cap33');
  const overCustom = [...customSkills, { id: 'user-isolated-over', name: '超出的方法', description: '仅检查上限', instructions: '只用于合成校验' }];
  const { self, workspace } = await current(A.id);
  await request('PATCH', `/workspaces/${workspace.id}`, { generation: 1, operationId: op(), baseVersion: workspace.version, baseSelfVersion: self.version, ...workspaceFields(workspace), customSkills: overCustom, skills: [...allAndCustom, 'user-isolated-over'] }, 400);
  eq((await current(A.id)).workspace.skills.length, 33, 'cap+1 and seventh custom cannot change valid saved selection');

  const backup = await request('GET', '/export'), restored = await createIslandHost({ owner: 'skill-execution-restored-owner' });
  try {
    const response = await restored.http('POST', '/import', { generation: 1, operationId: op(), backup });
    eq(response.status, 200, 'complete backup with33 enabled methods imports through actual HTTP route');
    const exported = await restored.call('GET', '/export');
    eq(exported.data.workspaces, backup.data.workspaces, 'backup preserves all catalogue and owner methods per self');
    const originalRuns = backup.data.runs.map(r => ({ id: r.id, skillId: r._skillId }));
    eq(exported.data.runs.map(r => ({ id: r.id, skillId: r._skillId })), originalRuns, 'full restore retains actual selected method identity');
    eq((await restored.call('GET', '/world')).ai.usedToday, 0, 'restore cannot dispatch model calls');
  } finally { restored.cleanup(); }
  eq(originalA.skills, ['situation', 'history'], 'original baseline object remains unchanged');
  console.log(JSON.stringify({ passed: true, checks, availableSkills: available.length, modelMethods: talk.length, cap: MAX_ENABLED_SKILLS, simulatedProviderCalls: providerCalls, realProviderCalls: 0, productionWrites: 0, scope: 'actual HTTP routes/dispatcher and isolated SQLite; synthetic identity/provider; no model semantic claim' }));
} finally { h.cleanup(); }
