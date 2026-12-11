import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const {CATALOG} = await import('../../lib/i18n/catalog.ts');
const {LANGS, translate} = await import('../../lib/i18n/core.ts');
const {getLocaleMessages} = await import('../../lib/i18n/locale-messages.ts');

// Existing pages also use these labels, sometimes through data attributes or computed keys.
const keys = new Set([
  '学校', '研究室（升学目录）', '导师', '研究目录', '我的收藏', '我的安装', '老师给你的练习', '已发布的方法', '免费练习', '系统方法',
  '通用', '申请', '学习', '研究', '全国目录覆盖', '我的资料', '任务对象', '尚未关联目录对象。',
  '本任务读取的来源', '尚无已读取的来源。', '仅显示最近 50 条对话中的来源。',
  '申请对象', '校方来源', '申请指导方法', '查看随附的 Skill', '已收录的大学和研究室', '名称或学校代码',
  '资料卡所附的 Skill', '研究室', '原文入口待核', '校方研究目录', '已收录', '学校官网', '研究室官网',
  '校方具名教员名录', '校方导师档案原文', '版本 {v}', '资料库第 {r} 版', '分布在 {n} 所学校', '核对于 {d}',
  '{n} 个核到校方详情页', '从目录继续查研究室', '目录导航', '选这位导师', '选这所学校', '选这个目录',
  '选这个研究室', '学生视角预览', '返回创作台', '进入作品试用', '审阅变更并发布', '草稿', '打开编辑器',
  '站内 Skill 库', '用这份 Skill 创作', '选用方法新建计划', '打开任务', '收起', '（未命名）', '已保存',
  '进入方法交付台', '完成标准', '版本', '步骤', '原版', '用它起草我的练习',
  '这个方法版本已不可用，请在当前任务中更换或撤下。', '任务正在处理，请等本次回复完成后再修改。',
]);

// The two new views need complete UI translations even when their data is in its original language.
// Extract both arms of literal choices, without interpreting user-provided method content as UI.
function collectLiteral(expression) {
  if (ts.isStringLiteral(expression)) {
    keys.add(expression.text);
  } else if (ts.isConditionalExpression(expression)) {
    collectLiteral(expression.whenTrue);
    collectLiteral(expression.whenFalse);
  }
}
for (const file of [
  'components/unified/u-resource-library.tsx', 'components/unified/u-task-methods.tsx',
  'lib/server/unified/task-methods.ts',
]) {
  const source = readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
  const root = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === 't') collectLiteral(node.arguments[0]);
      if (node.expression.text === 'uFail') collectLiteral(node.arguments[1]);
    }
    ts.forEachChild(node, visit);
  }
  visit(root);
}

const vars = {n: 12, r: 71, v: 32, d: '2026-11-20'};
const placeholders = text => [...new Set([...text.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)].map(match => match[1]))].sort();
for (const {id} of LANGS) {
  const messages = await getLocaleMessages(id);
  for (const key of keys) {
    assert.ok(CATALOG[key], 'Missing English/Japanese text for ' + key);
    const pair = CATALOG[key];
    const raw = messages ? messages[key] : id === 'en' ? pair[0] : id === 'ja' ? pair[1] : key;
    assert.ok(typeof raw === 'string' && raw.trim(), id + ' missing explicit translation: ' + key);
    assert.deepEqual(placeholders(raw), placeholders(key), id + ' placeholders in ' + key);
    const rendered = translate(CATALOG, id, key, vars, messages);
    for (const name of placeholders(key)) {
      assert.ok(rendered.includes(String(vars[name])), id + ' did not insert ' + name + ' for ' + key);
    }
  }
}
console.log(JSON.stringify({languages: LANGS.length, interfaceKeys: keys.size, localizedLabels: LANGS.length * keys.size}));
