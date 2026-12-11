import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';

const requireNode = createRequire(import.meta.url), source = readFileSync(new URL('./workspace-navigation.tsx', import.meta.url), 'utf8');
let checks = 0;
const ok = (v, m) => { assert.ok(v, m); checks++; }, eq = (a, b, m) => { assert.deepEqual(a && typeof a === 'object' ? normalized(a) : a, b && typeof b === 'object' ? normalized(b) : b, m); checks++; };
const normalized = value => JSON.parse(JSON.stringify(value));
const self = id => ({ id, name: '合成分身' + id, idea: '合成用途' + id + '；不是本人经历', color: '#558da1', outfit: 'everyday' });
function all(node, predicate, result = []) { if (!node) return result; if (Array.isArray(node)) { node.forEach(n => all(n, predicate, result)); return result; } if (typeof node !== 'object') return result; if (predicate(node)) result.push(node); all(node.props?.children, predicate, result); return result; }
const text = n => n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(text).join('') : text(n.props?.children);
const button = (tree, aria) => all(tree, n => n.type === 'button' && n.props['aria-label'] === aria)[0];
function harness(storage = new Map()) {
    const state = [], refs = [], effects = [], pending = [], actions = [], listeners = new Map(); let si = 0, ri = 0, ei = 0, denyStorage = false, focused = [], previousFocusRestored = 0;
    class Element { constructor(id) { this.id = id; this.isConnected = true; } focus() { focused.push(this.id); } getClientRects() { return [{}]; } }
    const previous = new Element('prior'); previous.focus = () => { previousFocusRestored++; };
    const first = new Element('first'), last = new Element('last');
    const asideDOM = { querySelector: () => first, querySelectorAll: () => [first, last], contains: el => el === first || el === last };
    const document = { activeElement: previous, addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: (name, fn) => { if (listeners.get(name) === fn) listeners.delete(name); } };
    const react = { ...React, useState(initial) { const i = si++; if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial; return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }]; }, useRef(initial) { const i = ri++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; }, useEffect(fn, deps) { const i = ei++, old = effects[i]; if (!old || !deps || deps.length !== old.deps?.length || deps.some((v, i) => !Object.is(v, old.deps[i]))) { effects[i] = { deps }; pending.push(() => { old?.cleanup?.(); effects[i].cleanup = fn(); }); } } };
    const out = { exports: {} }, context = { module: out, exports: out.exports, console, HTMLElement: Element, document, localStorage: { getItem: key => { if (denyStorage) throw Error('synthetic storage denied'); return storage.get(key) ?? null; }, setItem: (key, value) => { if (denyStorage) throw Error('synthetic storage denied'); storage.set(key, value); } }, require: name => name === 'react' ? react : name === 'react/jsx-runtime' ? JSX : name.endsWith('.css') ? {} : requireNode(name) };
    vm.runInNewContext(ts.transpileModule(source, { fileName: 'workspace-navigation.tsx', compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, context);
    let props = { ownerKey: 'synthetic-A', generation: 2, selves: ['A', 'B', 'C', 'D', 'E', 'F'].map(self), selectedId: 'F', active: null, mode: 'user', collapsed: false, mobileOpen: false, trashCount: 0, renderPortrait: s => React.createElement('svg', { 'data-portrait': s.id }), onNavigate: dest => actions.push(['navigate', dest]), onHome: () => actions.push(['home']), onCreateSelf: () => actions.push(['create']), onChooseSelf: id => actions.push(['self', id]), onToggle: () => actions.push(['toggle']), onCloseMobile: () => actions.push(['closeMobile']), onModeChange: mode => actions.push(['mode', mode]), onSearch: () => actions.push(['search']) };
    const render = next => { props = { ...props, ...next }; si = ri = ei = 0; const tree = out.exports.WorkspaceNavigation(props); tree.props.ref.current = asideDOM; return tree; };
    const runEffects = () => { while (pending.length) pending.shift()(); };
    return { exports: out.exports, state, storage, render, effects: runEffects, actions, denyStorage: v => { denyStorage = v; }, keydown: event => listeners.get('keydown')?.(event), listeners, focus: () => focused, setActiveElement: el => { document.activeElement = el; }, first, last, unmount: () => effects.forEach(e => e?.cleanup?.()), restoredFocus: () => previousFocusRestored };
}

const h = harness(), { navigationPreferenceKey, parseNavigationPreferences, navigationSelfSummary } = h.exports;
const summary = navigationSelfSummary(['A', 'B', 'C', 'D', 'E', 'F'].map(self), 'F', false);
eq(summary.map(x => x.id), ['A', 'B', 'C', 'F'], 'current self never disappears behind summary');
eq(navigationSelfSummary(['A', 'B', 'C', 'D', 'E'].map(self), 'A', false).length, 4);
eq(navigationSelfSummary(['A', 'B', 'C', 'D', 'E'].map(self), 'A', true).length, 5);
eq(navigationSelfSummary([], null, false).length, 0);
ok(navigationPreferenceKey('owner:A', 1) !== navigationPreferenceKey('owner', 1));
ok(navigationPreferenceKey('A', 1) !== navigationPreferenceKey('A', 2));
for (const raw of [null, '', '{', '{}', JSON.stringify({ version: 2, open: {}, showAll: false }), JSON.stringify({ version: 1, open: {}, showAll: false }), JSON.stringify({ version: 1, open: { selves: true, current: true, discover: false, creator: false, utility: false }, showAll: false, text: 'private' }), 'x'.repeat(1501)]) eq(parseNavigationPreferences(raw), null);
let tree = h.render(); h.effects(); tree = h.render();
const html = renderToStaticMarkup(tree);
for (const label of ['新建分身', '我的分身', '发现能力', '我的创作', '账户与帮助']) ok(html.includes(label), label + ' is plainly visible');
ok(!html.includes('下方内容仅属于这个分身')); ok(!html.includes('合成用途'), 'self rows show a name without repeating its background');
ok(!button(tree, '创作者销售管理')); ok(!button(tree, '展开创作者工作区'));
for (const aria of ['想做的事与突破点', '对话记录', '留下的理解', '编辑分身', '我的资料', '私密备份与恢复', '分身回收站', '说明与帮助', '分身广场', '能力包', '我的已购与试用']) ok(!button(tree, aria), aria + ' stays in its explicit menu');
const currentNav = all(tree, n => n.type === 'nav' && n.props['aria-label'] === '当前分身功能')[0];
eq(all(currentNav, n => n.type === 'button').length, 5, 'current self exposes four common actions plus More');
eq(all(tree, n => n.props?.['data-self-select']).length, 4);
eq(all(tree, n => n.props?.['data-self-select']).map(n => n.props['data-self-id']), ['A', 'B', 'C', 'F']);
eq(button(tree, '选择分身合成分身F').props['aria-pressed'], true);
eq(h.actions.length, 0, 'render and restoring metadata never navigate or send');
eq(h.storage.size, 0, 'defaults are not written over an older preference');
button(tree, '搜索我的内容').props.onClick(); button(tree, '建立一个分身').props.onClick(); button(tree, '返回分身架构').props.onClick(); button(tree, '选择分身合成分身F').props.onClick(); button(tree, '分身架构').props.onClick();
eq(h.actions, [['search'], ['create'], ['home'], ['self', 'F'], ['home']]);
for (const [aria, dest] of [['与分身聊天', 'situation'], ['材料库', 'materials'], ['技能库', 'skills'], ['聊天成果', 'results'], ['我的创作', 'creations']]) { button(tree, aria).props.onClick(); eq(h.actions.at(-1), ['navigate', dest]); }
button(tree, '更多分身功能').props.onClick(); tree = h.render();
for (const [aria, dest] of [['想做的事与突破点', 'background'], ['对话记录', 'history'], ['留下的理解', 'memory'], ['编辑分身', 'appearance']]) { button(tree, aria).props.onClick(); eq(h.actions.at(-1), ['navigate', dest]); }
button(tree, '更多分身功能').props.onClick(); tree = h.render(); ok(!button(tree, '对话记录'), 'More can collapse after use');
button(tree, '展开发现与能力').props.onClick(); tree = h.render();
for (const [aria, dest] of [['分身广场', 'market'], ['能力包', 'capabilities'], ['我的已购与试用', 'purchases']]) { button(tree, aria).props.onClick(); eq(h.actions.at(-1), ['navigate', dest]); }
const saved = [...h.storage.values()][0]; ok(saved); ok(!saved.includes('合成用途')); ok(!saved.includes('合成分身')); ok(!saved.includes('selectedId')); ok(!saved.includes('user')); ok(saved.includes('"discover":true'));
tree = h.render({ mode: 'creator' }); ok(button(tree, '展开创作者工作区')); ok(!button(tree, '创作者销售管理')); button(tree, '展开创作者工作区').props.onClick(); tree = h.render();
for (const [aria, dest] of [['创作者工作室', 'creator'], ['创作者销售管理', 'sales']]) { button(tree, aria).props.onClick(); eq(h.actions.at(-1), ['navigate', dest]); }
const beforeMode = h.actions.length; button(tree, '用户模式').props.onClick(); eq(h.actions.length, beforeMode + 1); eq(h.actions.at(-1), ['mode', 'user'], 'switching a view does not itself navigate');
tree = h.render({ active: 'memory', mode: 'user' }); eq(button(tree, '留下的理解').props['aria-current'], 'page'); ok(!button(tree, '创作者销售管理'));
tree = h.render({ active: 'purchases' }); ok(button(tree, '我的已购与试用'), 'active destination keeps its group visible');
tree = h.render({ active: 'profiles', trashCount: 3 }); ok(button(tree, '我的资料'), 'profile deep link reveals the account menu'); ok(text(button(tree, '分身回收站')).includes('3'));
for (const [aria, dest] of [['我的资料', 'profiles'], ['私密备份与恢复', 'backup'], ['分身回收站', 'trash'], ['说明与帮助', 'help']]) { button(tree, aria).props.onClick(); eq(h.actions.at(-1), ['navigate', dest]); }
tree = h.render({ active: null }); button(tree, '展开数据与帮助').props.onClick(); tree = h.render(); ok(button(tree, '我的资料')); button(tree, '收起数据与帮助').props.onClick(); tree = h.render(); ok(!button(tree, '我的资料'), 'the account menu is explicitly collapsible');
const staleDiscoveryToggle = button(tree, '收起发现与能力');
tree = h.render({ ownerKey: 'synthetic-B', generation: 7 }); h.effects(); tree = h.render(); ok(button(tree, '展开发现与能力'), 'another owner does not inherit open group preference'); eq(h.storage.size, 1);
staleDiscoveryToggle.props.onClick(); tree = h.render(); eq(h.storage.size, 1, 'a stale owner callback cannot write a preference'); ok(button(tree, '展开发现与能力'));
h.denyStorage(true); button(tree, '展开发现与能力').props.onClick(); tree = h.render(); ok(button(tree, '分身广场'), 'storage unavailable still leaves UI operable'); eq(h.storage.size, 1); h.denyStorage(false);
button(tree, '收起发现与能力').props.onClick(); tree = h.render(); eq(h.storage.size, 2);
const staleGenerationToggle = button(tree, '展开发现与能力');
tree = h.render({ generation: 8 }); h.effects(); tree = h.render(); ok(button(tree, '展开发现与能力'), 'a new generation resets menu preference'); staleGenerationToggle.props.onClick(); eq(h.storage.size, 2, 'a stale generation callback cannot save into its old scope');
tree = h.render({ selves: [], selectedId: null }); ok(text(tree).includes('先选择或建立一个分身')); ok(!button(tree, '与分身聊天')); ok(button(tree, '建立一个分身')); ok(!text(tree).includes('成长分数'));

const railHarness = harness(); railHarness.render(); railHarness.effects(); let railTree = railHarness.render({ collapsed: true });
ok(railTree.props.className.includes('wn-rail')); eq(all(railTree, n => n.props?.['data-self-select']).length, 4); ok(button(railTree, '材料库').props.title);
for (const aria of ['对话记录', '能力包', '私密备份与恢复']) ok(!button(railTree, aria), 'rail does not force ' + aria + ' open');
button(railTree, '更多分身功能').props.onClick(); railTree = railHarness.render(); ok(button(railTree, '对话记录').props.title);
button(railTree, '展开发现与能力').props.onClick(); railTree = railHarness.render(); ok(button(railTree, '能力包'));
button(railTree, '展开数据与帮助').props.onClick(); railTree = railHarness.render(); ok(button(railTree, '私密备份与恢复'));
button(railTree, '展开导航').props.onClick(); eq(railHarness.actions.at(-1), ['toggle']);

const shared = new Map(), knownKey = navigationPreferenceKey('synthetic-A', 2);
shared.set(knownKey, JSON.stringify({ version: 1, open: { selves: true, current: true, discover: true, creator: false, utility: false }, showAll: true }));
const restored = harness(shared); restored.render(); restored.effects(); tree = restored.render(); eq(all(tree, n => n.props?.['data-self-select']).length, 6); ok(button(tree, '能力包')); eq(restored.actions.length, 0);
const show = button(tree, '收起分身列表'); show.props.onClick(); tree = restored.render(); eq(all(tree, n => n.props?.['data-self-select']).length, 4); eq(JSON.parse(shared.get(knownKey)).showAll, false);

const mobile = harness(); tree = mobile.render({ mobileOpen: true, collapsed: true }); mobile.effects(); tree = mobile.render(); ok(!tree.props.className.includes('wn-rail'), 'drawer uses expanded layout even when desktop was collapsed'); eq(mobile.focus(), ['first']);
let prevented = 0, stopped = 0; const event = (key, shiftKey = false) => ({ key, shiftKey, preventDefault: () => { prevented++; }, stopPropagation: () => { stopped++; } });
mobile.setActiveElement(mobile.last); mobile.keydown(event('Tab')); eq(mobile.focus().at(-1), 'first'); mobile.setActiveElement(mobile.first); mobile.keydown(event('Tab', true)); eq(mobile.focus().at(-1), 'last'); mobile.keydown(event('Escape')); eq(mobile.actions.at(-1), ['closeMobile']); eq(prevented, 3); eq(stopped, 1);
mobile.unmount(); eq(mobile.listeners.size, 0); eq(mobile.restoredFocus(), 1);
ok(!source.includes('fetch(')); ok(!source.includes('/api/')); ok(!source.includes('setInterval('));
const css = readFileSync(new URL('./workspace-navigation.css', import.meta.url), 'utf8'); ok(/min-height:\s*44px/.test(css)); ok(css.includes(':focus-visible')); ok(css.includes('prefers-reduced-motion')); ok(/overflow-y:\s*auto/.test(css));
console.log(JSON.stringify({ passed: true, checks, scope: 'Actual navigation component handlers and SSR through controlled React/storage/focus adapters; synthetic data only, not rendered browser/production/model.', productionWrites: 0, realModelCalls: 0 }));
