import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import * as JSX from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';

const requireNode = createRequire(import.meta.url);
const source = readFileSync(new URL('./simple-home.tsx', import.meta.url), 'utf8');
const module = {exports: {}};
const unexpected = () => { throw new Error('The home must only invoke supplied navigation callbacks'); };
vm.runInNewContext(ts.transpileModule(source, {
  fileName: 'simple-home.tsx',
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX}
}).outputText, {
  module, exports: module.exports,
  require: name => name.endsWith('.css') ? {} : name === 'react/jsx-runtime' ? JSX : requireNode(name),
  fetch: unexpected,
  localStorage: {getItem: unexpected, setItem: unexpected},
  sessionStorage: {getItem: unexpected, setItem: unexpected}
});
const {SimpleHome} = module.exports;
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
function all(node, predicate, result = []) {
  if (Array.isArray(node)) { node.forEach(child => all(child, predicate, result)); return result; }
  if (!node || typeof node !== 'object') return result;
  if (predicate(node)) result.push(node);
  all(node.props?.children, predicate, result);
  return result;
}
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const find = (tree, predicate) => all(tree, predicate)[0];
const byText = (tree, label) => find(tree, node => node.type === 'button' && text(node) === label);
const self = id => ({id, name: '合成分身' + id, purpose: '', idea: '只考虑，不承诺行动。', color: '#558da1', outfit: 'everyday-bob'});
const selves = [self('A'), {...self('B'), purpose: '比较合成申请方向，保留未知。'}];
const actions = [], portraits = [];
const props = {
  selves, selectedId: 'B', hasAI: true,
  onChoose: id => actions.push(['choose', id]),
  onCreate: () => actions.push(['create']),
  onProfile: () => actions.push(['profile']),
  onManage: (id, action) => actions.push(['manage', id, action]),
  onWorkspace: (id, view) => actions.push(['workspace', id, view]),
  renderPortrait: value => { portraits.push(value); return JSX.jsx('svg', {'data-original-portrait': value.id}); }
};
const tree = SimpleHome(props);
eq(actions, [], 'Rendering cannot navigate, mutate or run AI');
eq(portraits, selves, 'The existing portrait renderer receives original self objects');
eq(portraits[0], selves[0]);
const markup = renderToStaticMarkup(tree);
ok(markup.includes('我的分身') && markup.includes('只考虑，不承诺行动。') && markup.includes('比较合成申请方向，保留未知。'), 'Actual self names and purposes remain readable');
eq(all(tree, node => node.type === 'article').length, 2);
const cardA = find(tree, node => node.type === 'article' && node.props['data-self-id'] === 'A');
const cardB = find(tree, node => node.type === 'article' && node.props['data-self-id'] === 'B');
eq(cardA.props['aria-current'], undefined);
eq(cardB.props['aria-current'], 'true');
byText(cardA, '开始聊天').props.onClick();
find(cardB, node => node.type === 'button' && node.props.className === 'simple-home-portrait').props.onClick();
byText(tree, '我的资料').props.onClick();
byText(tree, '创建分身').props.onClick();
eq(actions, [['choose', 'A'], ['choose', 'B'], ['profile'], ['create']], 'Each visible entry forwards the requested action');

let closed = 0;
const event = {currentTarget: {closest: selector => { eq(selector, 'details'); return {removeAttribute: name => {eq(name, 'open'); closed++;}}; }}};
for (const label of ['资料与技能', '分身设置', '移入回收站']) byText(cardA, label).props.onClick(event);
eq(actions.slice(4), [['workspace', 'A', 'materials'], ['manage', 'A', undefined], ['manage', 'A', 'trash']], 'Management always forwards the card id, even when another self is selected');
eq(closed, 3, 'A chosen destination closes its native disclosure');

// Old elements keep their original callback and id. The host owns authorization;
// this surface must not route an old action through the newly selected self.
const nextActions = [];
SimpleHome({...props, selves: [self('C')], selectedId: 'C', onChoose: id => nextActions.push(id), onManage: (...args) => nextActions.push(args)});
byText(cardA, '开始聊天').props.onClick();
byText(cardA, '移入回收站').props.onClick(event);
eq(actions.at(-2), ['choose', 'A']);
eq(actions.at(-1), ['manage', 'A', 'trash']);
eq(nextActions, [], 'Stale elements cannot borrow a new callback scope');

const details = find(cardA, node => node.type === 'details');
let prevented = 0, stopped = 0, focused = 0;
details.props.onKeyDown({key: 'Escape', preventDefault: () => prevented++, stopPropagation: () => stopped++, currentTarget: {open: true, removeAttribute: () => closed++, querySelector: () => ({focus: () => focused++})}});
eq([prevented, stopped, focused], [1, 1, 1], 'Escape dismisses a menu and restores its trigger focus');

let emptyPortraits = 0;
const emptyActions = [];
const empty = SimpleHome({...props, selves: [], selectedId: null, hasAI: false, onCreate: () => emptyActions.push('create'), renderPortrait: () => {emptyPortraits++; return null;}});
const emptyMarkup = renderToStaticMarkup(empty);
eq(emptyPortraits, 0);
eq(all(empty, node => node.type === 'article').length, 0);
ok(emptyMarkup.includes('创建第一个分身') && emptyMarkup.includes('AI 尚未连接'), 'The empty state directs the next action and reflects AI availability');
byText(empty, '创建第一个分身').props.onClick();
eq(emptyActions, ['create']);
const disconnected = SimpleHome({...props, hasAI: false});
const disconnectedButton = byText(find(disconnected, node => node.type === 'article'), '开始聊天');
ok(!disconnectedButton.props.disabled, 'Disconnected AI does not block access to the chat and its existing draft');
ok(!markup.includes('AI 尚未连接'), 'A configured AI has no redundant connection badge');
const recentItems=Array.from({length:7},(_,i)=>({selfId:i%2?'B':'A',selfName:'分身'+i,topicId:'topic-'+i,topicEpoch:1,title:'合成任务'+i,description:'原任务描述'+i,updatedAt:'2026-11-01T00:00:00Z'}));const opened=[];const recentPage=SimpleHome({...props,recent:recentItems,onRecent:item=>opened.push(item)});const recentHTML=renderToStaticMarkup(recentPage);ok(recentHTML.includes('查看全部工作（7）'),'Older tasks remain reachable in the expanded list');const recentButtons=all(recentPage,node=>node.type==='button'&&node.props.className==='home-recent');eq(recentButtons.length,7);recentButtons[6].props.onClick();eq(opened[0],recentItems[6],'Recent task forwards its original self and topic');
/* One keyboard stop per self: the portrait is mouse-only and hidden from screen readers; the labelled chat button remains. */{const portraitMarkup=renderToStaticMarkup(SimpleHome({...props}));ok(/class="simple-home-portrait" tabindex="-1" aria-hidden="true"/.test(portraitMarkup),'Portrait button is not a duplicate tab stop');}
const {recentSubtitle} = module.exports;
eq(recentSubtitle({title:'帮我写一份陈述', description:'帮我写一份陈述'}), '打开继续', 'A task whose latest text equals its title is not shown twice');
eq(recentSubtitle({title:'帮我写一份很长的陈述 第二行', description:'帮我写一份很长的陈述'}), '打开继续', 'A truncated copy of the title is not repeated');
eq(recentSubtitle({title:'合成任务', description:'未发送的输入：补充材料'}), '未发送的输入：补充材料', 'A different latest message is still shown');
eq(recentSubtitle({title:'合成任务', description:''}), '打开继续', 'An empty description falls back to the open hint');
const sameText=renderToStaticMarkup(SimpleHome({...props,recent:[{selfId:'A',selfName:'临时任务',temporaryTaskId:'t1',title:'同一句话',description:'同一句话',updatedAt:'2026-11-01T00:00:00Z'}]}));
eq(sameText.split('同一句话').length-1, 1, 'Rendered recent list shows the repeated sentence once');
console.log(`simple-home: ${checks} callback, scope-forwarding, empty-state and SSR checks passed`);
