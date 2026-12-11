import assert from 'node:assert/strict';
import { createUnifiedHost, reply } from '../b34/unified-host.mjs';

// Complements journey-test: only a valid current grant may reach the model or a saved result.
const host = await createUnifiedHost({ owner: 'material-test-owner' });
const marker = 'end-of-file-private-line';
const longText = 'This synthetic source has many lines of research notes.\n'.repeat(105) + marker;
let calls = 0;
let duringReply = null;
const read = path => host.ok('GET', path);
const post = (path, body, idem) => host.ok('POST', path, body, { idem });

async function parseFile(name, text, license = 'own_work') {
  const bytes = new TextEncoder().encode(text);
  const upload = await post('/materials/upload-url', {
    filename: name + '.txt', size: bytes.length, license,
  }, 'upload-' + name);
  await host.ok('PUT', upload.uploadUrl.replace('/api/v2', ''), bytes);
  await post('/materials/' + upload.material.id + '/process', {}, 'parse-' + name);
  await host.drain();
  const source = (await read('/materials/' + upload.material.id)).material;
  assert.equal(source.parse.state, 'parsed');
  return { id: source.id, version: source.version };
}

try {
  host.state.env.pojuai = 'synthetic';
  host.state.env.ISLAND_ALLOWED_ACCOUNTS = 'material-test-owner';
  await host.ok('PUT', '/settings/budget', {
    version: 0, config: {
      version: 0, currency: 'USD', runLimit: 1000000, monthlyLimit: 10000000, updatedAt: null,
      prices: [{ model: 'synthetic-test-model', currency: 'USD', inputPerMillion: 750000,
        cachedInputPerMillion: null, outputPerMillion: 4500000, searchPerCall: null,
        source: 'Synthetic test fixture', checkedOn: '2026-11-20' }],
    },
  });
  host.setDeps({ caller: async request => {
    const input = JSON.parse(request.input.at(-1).content);
    calls++;
    const doc = input.taskDocuments?.[0];
    if (doc) {
      assert.equal(doc.partial, true, 'model knows that the complete original was not read');
      assert.equal(doc.text, longText.slice(0, 4000));
      assert.ok(!JSON.stringify(input).includes(marker), 'the excess source text was not sent');
    }
    if (duringReply) await duringReply();
    return reply({
      mode: 'explain', explanation: 'Synthetic working copy.', nextAction: 'Review the draft.', checkQuestion: '',
      citations: [], action: 'finish', args: { kind: null, query: '', sourceId: '' },
      deliverables: [{ kind: 'email', title: 'Research lab letter', body: 'Dear Professor,\nI would like to ask about your work.' }],
    });
  } });

  const own = await parseFile('synthetic-own', longText);
  const publicFile = await parseFile('public-reference', 'Only original personal material may be selected.', 'public');
  const goal = 'Draft a letter to a prospective supervisor.';
  const initialCount = (await read('/workspace')).tasks.length;
  for (const [label, refs] of [
    ['stale', [{ ...own, version: own.version + 1 }]],
    ['license', [publicFile]],
    ['duplicate', [own, own]],
  ]) {
    const rejected = await host.http('POST', '/workspace/start', { text: goal, materials: refs }, { idem: 'start-invalid-' + label });
    assert.equal(rejected.status, 400, 'invalid source selection: ' + label);
  }
  assert.equal((await read('/workspace')).tasks.length, initialCount, 'invalid sources do not leave empty tasks');
  assert.equal(calls, 0);

  const task = await post('/workspace/start', { text: goal }, 'task-without-source');
  const path = '/workspace/conversations/' + task.thread;
  const materialPath = path + '/materials';
  const start = await read(materialPath);
  const attach = { action: 'attach', version: start.version, materialId: own.id, materialVersion: own.version };
  const blocked = await host.http('POST', materialPath, attach, { idem: 'while-first-task-runs' });
  assert.equal(blocked.status, 409);
  assert.equal((await read(materialPath)).materials.length, 0);
  await host.drain();
  const initialArtifact = path + '/' + task.messageId + '/artifacts/0';
  const firstBody = (await read(initialArtifact)).body;
  await post(materialPath, attach, 'after-first-response');
  const attached = await read(materialPath);
  assert.equal((await read(initialArtifact)).body, firstBody, 'an untouched earlier result can still be opened');
  const stale = await host.http('POST', materialPath, {
    action: 'detach', version: start.version, materialId: own.id,
  }, { idem: 'old-client-remove' });
  assert.equal(stale.status, 409);
  assert.equal((await read(materialPath)).materials[0].id, own.id);

  const followup = await post(path, { text: 'Use my newly attached source for another letter.', profileVersion: 0 }, 'use-own-text');
  await host.drain();
  const derived = path + '/' + followup.messageId + '/artifacts/0';
  assert.equal((await read(derived)).kind, 'email');
  const backup = await read('/account/export');
  const restored = await createUnifiedHost({ owner: 'another-synthetic-account' });
  try {
    assert.deepEqual((await restored.ok('POST', '/account/import-preview', backup)).problems, []);
    await restored.ok('POST', '/account/import', { confirm: true, export: backup });
    assert.deepEqual((await restored.ok('GET', materialPath)).materials, [], 'restoring a backup never restores a task grant');
    assert.equal((await restored.http('GET', derived)).status, 409);
  } finally {
    restored.cleanup();
  }
  duringReply = async () => {
    duringReply = null;
    await post(materialPath, { action: 'detach', version: attached.version, materialId: own.id }, 'withdraw-during-generation');
  };
  const revoked = await post(path, { text: 'Please use this source a second time.', profileVersion: 0 }, 'withdrawn-while-running');
  await host.drain();
  const result = (await read(path)).messages.find(row => row.id === revoked.messageId);
  assert.notEqual(result.state, 'ready', 'no stale result is committed after a mid-call withdrawal');
  assert.deepEqual(result.deliverables, []);
  assert.equal((await host.http('GET', derived)).status, 409, 'old dependent result is withheld');
  assert.equal((await read(initialArtifact)).body, firstBody, 'withdrawal keeps work independent of the source available');
  assert.equal(calls, 3);
  console.log(JSON.stringify({ invalidSelections: 3, checks: 'partial context, stale tab, unmodified result and in-flight withdrawal', syntheticCalls: calls, productionWrites: 0, realModelCalls: 0 }));
} finally {
  host.cleanup();
}
