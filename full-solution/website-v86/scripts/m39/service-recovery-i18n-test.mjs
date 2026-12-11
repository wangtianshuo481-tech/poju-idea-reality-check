import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const {CATALOG} = await import('../../lib/i18n/catalog.ts');
const {LANGS, translate} = await import('../../lib/i18n/core.ts');
const {getLocaleMessages} = await import('../../lib/i18n/locale-messages.ts');
const {OPS_STATUS, OPS_LABELS} = await import('../../lib/unified/operations.ts');

// The recovery message can also render the reason returned by trialStatus for a blocked account.
const keys = new Set([...Object.values(OPS_STATUS), OPS_LABELS.service,
  '领取体验后即可开始。', '体验尚未开放，可申请继续体验。', '体验已到期，已保存成果仍可使用。',
  '体验暂时暂停，已保存成果仍可使用。', '体验额度已用完，已保存成果仍可使用。',
]);
for (const name of ['components/unified/u-service-recovery.tsx', 'lib/unified/service-recovery.ts', 'lib/server/unified/service-issues.ts']) {
  const code = readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
  function scan(node) {
    if (ts.isStringLiteralLike(node) && /[㐀-鿿]/.test(node.text)) keys.add(node.text);
    ts.forEachChild(node, scan);
  }
  scan(file);
}
assert.ok(keys.has('本账户问题记录') && keys.has('AI 服务暂不可用'), 'Missing service recovery view labels');
const names = text => [...text.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)].map(m => m[1]).sort();
for (const {id} of LANGS) {
  const messages = await getLocaleMessages(id);
  for (const key of keys) {
    const pair = CATALOG[key];
    assert.ok(pair, 'Missing base translation for ' + key);
    const raw = messages ? messages[key] : id === 'en' ? pair[0] : id === 'ja' ? pair[1] : key;
    assert.ok(typeof raw === 'string' && raw.trim(), 'Missing ' + id + ' translation for ' + key);
    assert.deepEqual(names(raw), names(key), id + ' placeholders in ' + key);
    const values = Object.fromEntries(names(key).map((name, i) => [name, 'test' + i]));
    const rendered = translate(CATALOG, id, key, values, messages);
    for (const value of Object.values(values)) assert.ok(rendered.includes(value), key);
  }
}
console.log(JSON.stringify({languages: LANGS.length, messageKeys: keys.size, translations: LANGS.length * keys.size}));
