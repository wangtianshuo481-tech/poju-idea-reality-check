import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), nativeRequire = createRequire(import.meta.url);
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a === undefined ? undefined : JSON.parse(JSON.stringify(a)), b, m); checks++; };
const ok = (v, m) => { assert.ok(v, m); checks++; };
const throws = fn => { assert.throws(fn); checks++; };
const flush = () => new Promise(setImmediate), deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const stamp = '2026-11-02T00:00:00.000Z';
const actor = id => ({ id, name: '合成分身' + id, lifecycleVersion: 0, version: 1 });
const world = (patch = {}) => ({ ownerKey: 'synthetic-owner', generation: 2, revision: 1, selves: [actor('A'), actor('B')], workspaces: [], events: [], drafts: [], materials: [], runs: [], ...patch });
const item = (id = 'original', patch = {}) => ({ kind: 'result', id, selfId: 'A', selfName: '合成分身A', title: '合成成果：仍在考虑', snippet: '每周最多4小时，不接受周末。', createdAt: stamp, version: 1, eventType: 'speech', historical: false, canContinue: true, readOnly: false, restriction: '', ...patch });
const page = (items = [item()], patch = {}) => ({ ownerKey: 'synthetic-owner', generation: 2, selfId: null, items, nextCursor: null, hasMore: false, scopeNote: '只查当前已保存的记录，不供给模型。', ...patch });
const record = (patch = {}) => ({ ownerKey: 'synthetic-owner', generation: 2, selfId: 'A', event: { id: 'original', selfId: 'A', type: 'speech', text: '仍在考虑，每周最多4小时，不接受周末。\n\n<script>不执行</script>', createdAt: stamp, fictional: true, profileContextVersion: 1 }, record: item(), ...patch });
const all = (tree, predicate, result = []) => { if (Array.isArray(tree)) { for (const n of tree) all(n, predicate, result); return result; } if (!tree || typeof tree !== 'object') return result; if (predicate(tree)) result.push(tree); all(tree.props?.children, predicate, result); return result; };
const find = (tree, predicate) => all(tree, predicate)[0], text = tree => tree == null || typeof tree === 'boolean' ? '' : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : Array.isArray(tree) ? tree.map(text).join('') : text(tree.props?.children);
const button = (tree, label) => find(tree, n => n.type === 'button' && text(n) === label), field = (tree, label) => find(find(tree, n => n.type === 'label' && text(n).startsWith(label)), n => ['input', 'select'].includes(n.type));
const cards = tree => all(tree, n => typeof n.type === 'function' && n.type.name === 'IndexCard');
const html = tree => renderToStaticMarkup(tree);

function harness(name, extras = {}) {
  const states = [], refs = [], effects = [], queued = [], calls = [], opened = [], continued = [], memories = [], creations = [], snapshots = [], copied = [], downloads = []; let si = 0, ri = 0, ei = 0, clipboardDenied = false;
  let requestImpl = async path => path.includes('/records/') ? record() : page([item()], path.includes('/results') ? { selfId: 'A' } : {});
  const request = async (...args) => { calls.push(args); return requestImpl(...args); };
  const react = { ...React, useState(initial) { const i = si++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], v => { states[i] = typeof v === 'function' ? v(states[i]) : v; }]; }, useRef(initial) { const i = ri++; return refs[i] ?? (refs[i] = { current: initial }); }, useEffect(fn, deps) { const i = ei++, old = effects[i]; if (!old || deps.some((v, n) => !Object.is(v, old.deps[n]))) { effects[i] = { deps, cleanup: old?.cleanup }; queued.push(() => { old?.cleanup?.(); effects[i].cleanup = fn(); }); } } };
  const context = { console, Date, Map, Set, JSON, Object, Error, Promise, URLSearchParams, setTimeout, clearTimeout, Blob, navigator: { clipboard: { writeText: async t => { if (clipboardDenied) throw Error('synthetic clipboard failure'); copied.push(t); } } }, document: { createElement: () => ({ set href(v) {}, set download(v) { downloads.push(v); }, click() {} }) }, URL: Object.assign(class extends URL {}, { createObjectURL: () => 'blob:synthetic', revokeObjectURL() {} }) };
  const cache = new Map();
  function load(file) { file = resolve(file); if (cache.has(file)) return cache.get(file); const mod = { exports: {} }, env = { ...context, exports: mod.exports, module: mod }; env.require = name => { if (name === 'react') return react; if (name === 'react/jsx-runtime') return JSX; if (name === 'lucide-react') return new Proxy({}, { get: (_, key) => props => React.createElement('svg', { 'data-icon': String(key), ...props }) }); if (name.endsWith('.css')) return {}; if (name === './chat-reading') return { MessageSources: () => React.createElement('span', null, '独立来源核对入口') }; if (name.startsWith('.')) { let p = resolve(dirname(file), name); if (!extname(p)) p += existsSync(p + '.ts') ? '.ts' : '.tsx'; return load(p); } return nativeRequire(name); }; cache.set(file, mod.exports); vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, env); return mod.exports; }
  const exports = load(resolve(root, 'components/workspace-index.tsx'));
  let props = { world: world(), actor: actor('A'), request, onOpen: i => opened.push(i), onChat: () => opened.push('chat'), onContinue: e => continued.push(e), onRemember: e => memories.push(e), onCreateSkill: e => creations.push(e), onStateChange: s => snapshots.push(s), eventId: 'original', ...extras };
  const render = (next = {}) => { props = { ...props, ...next }; si = ri = ei = 0; return exports[name](props); };
  const runEffects = async () => { while (queued.length) queued.shift()(); await flush(); };
  return { exports, states, refs, calls, opened, continued, memories, creations, snapshots, copied, downloads, render, effects: runEffects, async mount(next) { render(next); await runEffects(); return render(); }, setRequest(fn) { requestImpl = fn; }, denyClipboard() { clipboardDenied = true; }, unmount() { effects.forEach(e => e?.cleanup?.()); } };
}
async function submit(h, q = '申请') { let t = h.render(); field(t, '搜索已保存的内容').props.onChange({ target: { value: q } }); t = h.render(); find(t, n => n.type === 'form').props.onSubmit({ preventDefault() {} }); await flush(); return h.render(); }

// A search is an explicit GET for saved content, never a model call.
const search = harness('WorkspaceSearch'); let t = await search.mount(); eq(search.calls.length, 0); ok(html(t).includes('这里不联网')); ok(html(t).includes('不用从头翻记录')); ok(button(t, '查找内容').props.disabled);
t = await submit(search, '申请 + 不接受'); eq(search.calls.length, 1); ok(search.calls[0][0].startsWith('/api/workspace-search?')); const url = new URL('https://synthetic.invalid' + search.calls[0][0]); eq(url.searchParams.get('q'), '申请 + 不接受'); eq(url.searchParams.get('type'), 'all'); eq(search.calls[0].length, 1); ok(html(t).includes('不接受周末')); eq(search.opened.length, 0); cards(t)[0].props.onOpen(cards(t)[0].props.item); eq(search.opened[0].id, 'original'); eq(search.snapshots.at(-1), { query: '申请 + 不接受', type: 'all', selfId: '', submitted: true });
field(t, '内容类型').props.onChange({ target: { value: 'materials' } }); t = search.render(); field(t, '搜索范围').props.onChange({ target: { value: 'current' } }); t = search.render(); eq(search.calls.length, 1, 'filter changes are not hidden searches'); eq(search.snapshots.at(-1).submitted, false); search.setRequest(async () => page([item('source', { kind: 'material', eventType: undefined, canContinue: false })], { selfId: 'A' })); t = await submit(search); const scoped = new URL('https://synthetic.invalid' + search.calls.at(-1)[0]); eq(scoped.searchParams.get('type'), 'materials'); eq(scoped.searchParams.get('selfId'), 'A'); ok(html(t).includes('材料')); eq(search.calls.every(c => c.length === 1), true);

// Reading all pages keeps matching original IDs; paging faults do not invent results.
const pagination = harness('WorkspaceSearch'); let counter = 0; pagination.setRequest(async () => { counter++; if (counter === 1) return page([item('first')], { nextCursor: 'next+cursor=', hasMore: true }); if (counter === 2) throw Error('合成读取中断'); return page([item('first'), item('second')]); }); t = await pagination.mount(); t = await submit(pagination); button(t, '读取更多匹配内容').props.onClick(); await flush(); t = pagination.render(); ok(html(t).includes('合成读取中断')); eq(cards(t).length, 1); ok(button(t, '读取更多匹配内容')); button(t, '读取更多匹配内容').props.onClick(); await flush(); t = pagination.render(); eq(cards(t).length, 2); ok(!button(t, '读取更多匹配内容')); eq(new URL('https://synthetic.invalid' + pagination.calls[1][0]).searchParams.get('cursor'), 'next+cursor=');
const empty = harness('WorkspaceSearch'); empty.setRequest(async () => page([])); t = await empty.mount(); t = await submit(empty); ok(html(t).includes('没有找到这次关键词')); eq(empty.opened.length, 0);

// A return to search can restore only its in-memory state; no browser storage or model.
const restored = harness('WorkspaceSearch', { initialState: { query: '原句', type: 'results', selfId: 'A', submitted: true } }); restored.setRequest(async () => page([item()], { selfId: 'A' })); t = await restored.mount(); eq(restored.calls.length, 1); eq(field(t, '搜索已保存的内容').props.value, '原句'); eq(new URL('https://synthetic.invalid' + restored.calls[0][0]).searchParams.get('type'), 'results');
const unsubmitted = harness('WorkspaceSearch', { initialState: { query: '尚未查找', type: 'messages', selfId: '', submitted: false } }); t = await unsubmitted.mount(); eq(unsubmitted.calls.length, 0); eq(field(t, '搜索已保存的内容').props.value, '尚未查找');
const invalidSnapshot = harness('WorkspaceSearch', { initialState: { query: '不应自动找', type: 'toString', selfId: '', submitted: true } }); t = await invalidSnapshot.mount(); eq(invalidSnapshot.calls.length, 0); eq(field(t, '搜索已保存的内容').props.value, '');

// Every scope change hides cached text before effects, then rejects the old async completion.
for (const patch of [{ ownerKey: 'another-owner' }, { generation: 3 }, { selves: [{ ...actor('A'), lifecycleVersion: 2 }, actor('B')] }, { workspaces: [{ selfId: 'A', profileContextVersion: 2 }] }]) {
  const race = harness('WorkspaceSearch'), wait = deferred(); race.setRequest(() => wait.promise); t = await race.mount(); t = await submit(race); const changedWorld = world(patch), changedActor = patch.selves?.[0] ?? actor('A'); t = race.render({ world: changedWorld, actor: changedActor }); ok(!html(t).includes('不接受周末'), 'before-effect hide'); await race.effects(); wait.resolve(page()); await flush(); t = race.render(); eq(cards(t).length, 0, 'late scope result rejected'); eq(race.opened.length, 0);
}
const stale = harness('WorkspaceSearch'); t = await stale.mount(); t = await submit(stale); const oldOpen = cards(t)[0].props.onOpen, oldItem = cards(t)[0].props.item; stale.render({ actor: actor('B') }); oldOpen(oldItem); eq(stale.opened.length, 0, 'queued old onOpen cannot cross scope');
const wrong = harness('WorkspaceSearch'); wrong.setRequest(async () => page([item('foreign', { selfId: 'C' })])); t = await wrong.mount(); t = await submit(wrong); ok(html(t).includes('归属')); eq(cards(t).length, 0); eq(wrong.opened.length, 0);

// The shared page contract is restrictive about ownership, cursor and record type.
const check = search.exports.checkedIndexPage;
for (const bad of [page([], { ownerKey: 'other' }), page([], { generation: 1 }), page([], { selfId: 'B' }), page([], { hasMore: true }), page([item('x', { kind: 'system' })]), page([item('x', { eventType: 'action' })]), page([item('x', { historical: true })]), page([item('x', { version: 0 })]), page([item('x', { readOnly: true })])]) throws(() => check(bad, world()));
throws(() => check(page([item('x', { kind: 'message', eventType: 'user' })], { selfId: 'A' }), world(), 'A', true));

// Results are read when explicitly opened and never synthesize cards from a failed request.
const results = harness('AllAIResults'); t = await results.mount(); eq(results.calls.length, 1); eq(results.calls[0][0], '/api/selves/A/results'); eq(cards(t).length, 1); ok(html(t).includes('不是经过认证的结论')); cards(t)[0].props.onOpen(cards(t)[0].props.item); eq(results.opened.length, 1);
const noActor = harness('AllAIResults', { actor: null }); t = await noActor.mount(); eq(noActor.calls.length, 0); ok(html(t).includes('先选择一个分身'));
const foreignResult = harness('AllAIResults'); foreignResult.setRequest(async () => page([item('B-result', { selfId: 'B' })], { selfId: 'A' })); t = await foreignResult.mount(); eq(cards(t).length, 0); ok(html(t).includes('归属')); eq(foreignResult.opened.length, 0);

// Detail renders immutable original text safely, and opening never sends it onward.
const detail = harness('WorkspaceRecord'); t = await detail.mount(); eq(detail.calls.length, 1); eq(detail.calls[0][0], '/api/selves/A/records/original'); eq(detail.continued.length, 0); ok(html(t).includes('仍在考虑')); ok(html(t).includes('&lt;script&gt;')); ok(!html(t).includes('<script>')); ok(button(t, '带回聊天继续处理')); ok(button(t, '从原话留下理解')); ok(button(t, '整理为私密Skill')); eq(detail.memories.length, 0); eq(detail.creations.length, 0);
button(t, '带回聊天继续处理').props.onClick(); await flush(); t = detail.render(); eq(detail.calls.length, 2, 'explicit next action rechecks server'); eq(detail.continued.length, 1); eq(detail.continued[0].id, 'original'); eq(detail.calls.every(c => c.length === 1), true, 'no write body or model');
button(t, '从原话留下理解').props.onClick(); await flush(); t = detail.render(); eq(detail.memories.length, 1); button(t, '整理为私密Skill').props.onClick(); await flush(); t = detail.render(); eq(detail.creations.length, 1);
await button(t, '复制原文').props.onClick(); t = detail.render(); eq(detail.copied[0], record().event.text); ok(html(t).includes('已复制原文')); detail.denyClipboard(); await button(t, '复制原文').props.onClick(); t = detail.render(); ok(html(t).includes('剪贴板暂不可用')); button(t, '下载原文').props.onClick(); eq(detail.downloads.length, 1); button(t, '返回这个分身聊天').props.onClick(); eq(detail.opened.at(-1), 'chat');

// Permissions are re-read at action time, not trusted from the earlier rendered card.
const revoke = harness('WorkspaceRecord'); t = await revoke.mount(); revoke.setRequest(async () => record({ record: item('original', { canContinue: false, readOnly: true, historical: true, restriction: '原来源已解除，仅回看' }) })); button(t, '带回聊天继续处理').props.onClick(); await flush(); t = revoke.render(); eq(revoke.continued.length, 0); ok(html(t).includes('原来源已解除')); ok(!button(t, '带回聊天继续处理')); ok(!button(t, '从原话留下理解')); ok(!button(t, '整理为私密Skill')); ok(button(t, '下载原文'));
const historical = harness('WorkspaceRecord'); historical.setRequest(async () => record({ record: item('original', { canContinue: false, readOnly: true, historical: true, restriction: '旧资料范围' }) })); t = await historical.mount(); ok(html(t).includes('这条记录仅供回看')); ok(!button(t, '带回聊天继续处理')); eq(historical.calls.length, 1);
const altered = harness('WorkspaceRecord'); t = await altered.mount(); altered.setRequest(async () => record({ event: { ...record().event, text: '不同新文本' } })); button(t, '带回聊天继续处理').props.onClick(); await flush(); t = altered.render(); eq(altered.continued.length, 0); ok(html(t).includes('原记录已变化'));
const wrongDetail = harness('WorkspaceRecord'); wrongDetail.setRequest(async () => record({ selfId: 'B' })); t = await wrongDetail.mount(); ok(html(t).includes('范围未能核对')); ok(!html(t).includes('不接受周末')); eq(wrongDetail.continued.length, 0);
const delayedAction = harness('WorkspaceRecord'); t = await delayedAction.mount(); const waiting = deferred(); delayedAction.setRequest(() => waiting.promise); button(t, '带回聊天继续处理').props.onClick(); delayedAction.render({ world: world({ generation: 3 }) }); await delayedAction.effects(); waiting.resolve(record()); await flush(); t = delayedAction.render(); eq(delayedAction.continued.length, 0); ok(!html(t).includes('不接受周末'));
const noPost = harness('WorkspaceRecord'); t = await noPost.mount(); const staleCopy = button(t, '复制原文').props.onClick, staleDownload = button(t, '下载原文').props.onClick; noPost.render({ actor: actor('B'), eventId: 'B-record' }); await staleCopy(); staleDownload(); eq(noPost.copied.length, 0); eq(noPost.downloads.length, 0);

const result = { recordedAtUTC: new Date().toISOString(), passed: true, checks, scope: 'Actual WorkspaceSearch/SelfResults/WorkspaceRecord handlers and shared contract through controlled React VM, synthetic GET transport and SSR. Not real browser, provider, production, or server authorization evidence.', realModelCalls: 0, productionWrites: 0 };
mkdirSync(resolve(root, 'outputs'), { recursive: true }); writeFileSync(resolve(root, 'outputs/NAV32-workspace-index-client-validation.json'), JSON.stringify(result, null, 2) + '\n'); console.log(JSON.stringify(result));
