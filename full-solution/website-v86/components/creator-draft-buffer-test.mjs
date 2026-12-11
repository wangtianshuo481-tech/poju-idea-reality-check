import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';

const out = { exports: {} };
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('./creator-draft-buffer.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module: out, exports: out.exports, crypto: webcrypto, Date, JSON, Object, Number, Array, Error, encodeURIComponent });
const { CreatorDraftBuffer, creatorDraftKey, creatorDraftBaseMatches, isCreatorDraftText, CREATOR_DRAFT_TTL } = out.exports;
let checks = 0;
const eq = (a, b, note) => { assert.deepEqual(a, b, note); checks++; };
const ok = (value, note) => { assert.ok(value, note); checks++; };
const reject = async (fn, code) => { await assert.rejects(fn, e => e.code === code); checks++; };
const normalize = value => JSON.parse(JSON.stringify(value));
const scope = (overrides = {}) => ({ ownerKey: 'authorized-synthetic-owner', generation: 4, packageId: 'synthetic-package', baseVersion: 3, creatorBaseVersion: 2, ...overrides });
const body = () => ({
    content: { name: '合成草稿', description: '合成测试，不是本人经历', audience: '', creatorName: '合成创作者', sharedSourceIds: [], sources: [], methods: [{ id: 'test-method', name: '', description: '', appliesTo: '', inputs: '', steps: [''], output: '', limits: '', sourceIds: [], dependencies: ['conversation'], needsUserMaterial: false }], priceYen: 0, license: '' },
    documents: [{ id: 'confirmed-doc', name: '合成资料', text: '只考虑，不代表决定。', hash: 'a'.repeat(64), characters: 12, origin: 'owner_confirmed_text', createdAt: '2026-11-02T00:00:00.000Z' }],
    sourceTitle: '尚未加入包内的合成文字', sourceText: '末尾否定：不是已决定。', sourceURL: 'https://example.invalid/fiction', sourceKind: 'document', creatorName: '合成作者', creatorBio: '合成介绍'
});
// Correct the character count using the actual synthetic text.
const textBody = () => { const b = body(); b.documents[0].characters = b.documents[0].text.length; return b; };
function harness({ lock = true } = {}) {
    const values = new Map(); let now = Date.parse('2026-11-02T00:00:00Z'), tokens = 0, failRead = false, failWrite = false, failRemove = false;
    const store = {
        get length() { return values.size; }, key: i => [...values.keys()][i] ?? null,
        getItem: k => { if (failRead) throw Error('synthetic read denial'); return values.get(k) ?? null; },
        setItem: (k, v) => { if (failWrite) throw Error('synthetic quota denial'); values.set(k, v); },
        removeItem: k => { if (failRemove) throw Error('synthetic remove denial'); values.delete(k); }
    };
    const queue = new Map();
    const exclusive = (key, work) => { const prior = queue.get(key) ?? Promise.resolve(); const next = prior.catch(() => {}).then(work); queue.set(key, next); return next; };
    const client = new CreatorDraftBuffer(store, lock ? exclusive : null, () => now, () => `token-${++tokens}`);
    return { client, values, store, exclusive, now: () => now, advance: ms => now += ms, deny: (read, write, remove = false) => { failRead = read; failWrite = write; failRemove = remove; } };
}

// Construction and reading do not opt in, preserve text or initiate a request.
const h = harness(), s = scope(), original = textBody();
eq(h.values.size, 0); eq(h.client.read(s), null); eq(normalize(h.client.list(s.ownerKey, s.generation)), []); eq(h.values.size, 0);
ok(isCreatorDraftText(original)); ok(isCreatorDraftText({ ...original, content: { ...original.content, methods: [] } }), 'incomplete editable methods are allowed');
const first = await h.client.claim(s, original, 'tab-one', null);
eq(first.scope.baseVersion, 3); eq(first.scope.creatorBaseVersion, 2); eq(first.expiresAt - first.savedAt, CREATOR_DRAFT_TTL); eq(first.text.sourceText, original.sourceText); eq(h.values.size, 1);
ok(creatorDraftKey(s).includes(s.ownerKey)); ok(creatorDraftKey(s).includes(':4:package:synthetic-package'));
original.content.name = 'later-mutated-input'; eq(h.client.read(s).text.content.name, '合成草稿', 'buffer is a deep snapshot');
const read = h.client.read(s); read.text.sourceText = 'not persisted'; eq(h.client.read(s).text.sourceText, '末尾否定：不是已决定。');
eq(h.client.read(scope({ ownerKey: 'another-owner' })), null); eq(h.client.read(scope({ generation: 5 })), null); eq(h.client.read(scope({ packageId: 'another-package' })), null);
eq(normalize(h.client.list('another-owner', 4)), []); eq(normalize(h.client.list(s.ownerKey, 5)), []); eq(h.client.list(s.ownerKey, 4).length, 1);
ok(creatorDraftBaseMatches(first, s)); ok(!creatorDraftBaseMatches(first, scope({ baseVersion: 4 }))); ok(!creatorDraftBaseMatches(first, scope({ creatorBaseVersion: 3 })));
await reject(() => h.client.claim(scope({ baseVersion: 4 }), textBody(), 'tab-two', first.revision), 'conflict');
await reject(() => h.client.write(scope({ baseVersion: 4 }), textBody(), 'tab-one', first.revision), 'conflict');

// Each update checks its lease and exact inspected revision under an origin lock.
const newer = textBody(); newer.sourceText = '较新输入，不能被旧保存回包清除。';
const second = await h.client.write(s, newer, 'tab-one', first.revision);
ok(second.revision !== first.revision); eq(second.draftId, first.draftId);
eq(await h.client.clear(s, first.revision, 'tab-one'), false); eq(h.client.read(s).revision, second.revision, 'late save does not clear new edits');
await reject(() => h.client.claim(s, textBody(), 'tab-two', first.revision), 'conflict');
await reject(() => h.client.write(s, textBody(), 'tab-two', second.revision), 'conflict');
const takeover = await h.client.claim(s, second.text, 'tab-two', second.revision);
eq(takeover.draftId, second.draftId); await reject(() => h.client.write(s, textBody(), 'tab-one', second.revision), 'conflict');
eq(await h.client.clear(s, takeover.revision, 'tab-one'), false); eq(h.client.read(s).leaseId, 'tab-two');
const concurrent = await Promise.allSettled([h.client.write(s, newer, 'tab-two', takeover.revision), h.client.write(s, textBody(), 'tab-two', takeover.revision)]);
eq(concurrent.filter(x => x.status === 'fulfilled').length, 1); eq(concurrent.filter(x => x.status === 'rejected' && x.reason.code === 'conflict').length, 1);
const committed = h.client.read(s); eq(await h.client.clear(s, committed.revision, 'tab-two'), true); eq(h.client.read(s), null); eq(h.values.size, 0);

// No binary/unconfirmed extraction/market grant/runtime operation is a local
// creator-text field; malformed data never becomes a recovery command.
for (const bad of [
    { ...textBody(), pendingBinary: { type: 'image' } },
    { ...textBody(), operationId: 'do-not-replay' },
    { ...textBody(), documents: [{ ...textBody().documents[0], origin: 'extracted_unconfirmed' }] },
    { ...textBody(), documents: [{ ...textBody().documents[0], bytes: 'binary' }] },
    { ...textBody(), documents: [{ ...textBody().documents[0], characters: 99 }] },
    { ...textBody(), content: { ...textBody().content, marketDelivery: { entitlementId: 'not-authored' } } },
    { ...textBody(), sourceText: '字'.repeat(8001) },
    { ...textBody(), sourceKind: 'execute-script' }
]) { ok(!isCreatorDraftText(bad)); await reject(() => h.client.claim(s, bad, 'tab-one', null), 'invalid'); }
eq(h.values.size, 0);
const malformed = harness(); malformed.values.set(creatorDraftKey(s), '{broken');
assert.throws(() => malformed.client.read(s), e => e.code === 'invalid'); checks++; eq(malformed.values.size, 1, 'bad entries are not silently overwritten');
await reject(() => malformed.client.claim(s, textBody(), 'tab-one', null), 'invalid');
const wrongScope = harness(); const valid = await wrongScope.client.claim(s, textBody(), 'tab-one', null); const raw = JSON.parse(wrongScope.values.get(creatorDraftKey(s))); raw.scope.ownerKey = 'forged-other-owner'; wrongScope.values.set(creatorDraftKey(s), JSON.stringify(raw));
assert.throws(() => wrongScope.client.read(s), e => e.code === 'invalid'); checks++;

// TTL affects validity; cleanup is explicit/on open, not a fictitious timer
// that would delete bytes while a browser is closed.
const exp = harness(), expRecord = await exp.client.claim(s, textBody(), 'tab-one', null); exp.advance(CREATOR_DRAFT_TTL + 1);
eq(exp.client.read(s), null); eq(normalize(exp.client.list(s.ownerKey, 4)), []); eq(exp.values.size, 1);
await reject(() => exp.client.write(s, textBody(), 'tab-one', expRecord.revision), 'expired'); await exp.client.prune(s); eq(exp.values.size, 0);
const afterExpiry = await exp.client.claim(s, textBody(), 'tab-one', null); ok(afterExpiry.draftId !== expRecord.draftId);
await exp.client.prune(s); eq(exp.client.read(s).revision, afterExpiry.revision, 'prune cannot delete live replacement');

// Unsupported locking, unavailable storage and quota failures are not saves.
const unsupported = harness({ lock: false }); await reject(() => unsupported.client.claim(s, textBody(), 'tab-one', null), 'unsupported'); eq(unsupported.values.size, 0);
const denied = harness(); denied.deny(false, true); await reject(() => denied.client.claim(s, textBody(), 'tab-one', null), 'storage'); eq(denied.values.size, 0); denied.deny(false, false); const safe = await denied.client.claim(s, textBody(), 'tab-one', null); denied.deny(false, true); await reject(() => denied.client.write(s, newer, 'tab-one', safe.revision), 'storage'); eq(denied.client.read(s).revision, safe.revision);
denied.deny(true, false); assert.throws(() => denied.client.read(s), e => e.code === 'storage'); checks++; denied.deny(false, false, true); await reject(() => denied.client.clear(s, safe.revision), 'storage'); eq(denied.client.read(s).revision, safe.revision);

// A new-package candidate has a stable draft identity but no server package or
// operation authority. Account-owned package buffers are independent of selves.
const drafts = harness(), blankScope = scope({ packageId: null, baseVersion: 0 }), blank = await drafts.client.claim(blankScope, textBody(), 'new-tab', null), existing = await drafts.client.claim(s, textBody(), 'existing-tab', null);
eq(drafts.client.list(s.ownerKey, 4).length, 2); ok(blank.draftId !== existing.draftId); eq(blank.scope.packageId, null); eq(creatorDraftKey(blankScope).endsWith(':new'), true); eq(drafts.client.read(blankScope).revision, blank.revision);
await reject(() => drafts.client.claim(scope({ packageId: null, baseVersion: 1 }), textBody(), 'new-tab', null), 'invalid');
eq(textBody().sourceText, '末尾否定：不是已决定。', 'all synthetic original inputs remain unchanged');
console.log(JSON.stringify({ passed: true, checks, scope: 'Pure creator device-buffer contract with synthetic text and serialized lock/storage adapters; no browser/model/server/production acceptance.', realModelCalls: 0, productionWrites: 0 }));
