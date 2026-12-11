import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
const {CATALOG}=await import('../../lib/i18n/catalog.ts');
const {CAT}=await import('../../lib/i18n/cat-growth.ts');
const {translate}=await import('../../lib/i18n/core.ts');
const {methodMarkdown}=await import('../../lib/growth/domain.ts');
const {recoveryPath}=await import('../../lib/unified/operations.ts');
let checks=0;
for(const [source,pair] of Object.entries(CAT))for(const [lang,expected] of [['en',pair[0]],['ja',pair[1]]]){assert.equal(translate(CATALOG,lang,source),expected,source);checks++;}
for(const path of ['/growth/projects','/growth/projects/p','/growth/projects/p/methods','/growth/projects/p/adopt','/growth/projects/p/actions','/growth/projects/p/actions/a/review','/growth/projects/p/handoffs','/growth/projects/p/handoffs/n/forget']){assert.ok(recoveryPath(path));checks++;}
for(const path of ['/growth/projects/p/export','/growth/projects/p/../../settings','/growth/projects/p/handoffs/n/forget?x=1']){assert.ok(!recoveryPath(path));checks++;}
const method={title:'我的方法\nname: evil',whenToUse:'A "quoted" description',steps:'1. Try a step.',check:'Observe',limits:'Not verified'};
for(const lang of ['zh','en','ja']){const md=methodMarkdown(method,lang);assert.ok(/^---\nname: [a-z0-9]+(?:-[a-z0-9]+)*\ndescription: /.test(md));assert.ok(md.includes('1. Try a step.'));checks+=2;}
const first=methodMarkdown({...method,title:'表达练习'}).split('\n')[1],second=methodMarkdown({...method,title:'读书复盘'}).split('\n')[1];assert.notEqual(first,second,'different Chinese method titles export distinct skill names');checks++;
console.log(JSON.stringify({passed:true,checks,translatedStrings:Object.keys(CAT).length,networkCalls:0}));
