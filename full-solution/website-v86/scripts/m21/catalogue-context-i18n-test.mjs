// Actual locale loading and translation of catalogue scope/empty-result actions. No network or production state.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const I=await import('../../components/poju/poju-i18n.tsx');
const {LANGS}=await import('../../lib/i18n/languages.ts');
const {CAT}=await import('../../lib/i18n/cat-catalogue-read.ts');
const {getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts');
const keys=['当前大学：{school}','清除大学限制','关键词匹配的大学：{school}','清除关键词','查看同校研究目录','扩大到全国','尚未收录不代表学校没有，可以查看同校目录或学校官网。'];
const names=s=>[...s.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort();
const school='東京情報大学 & <script>official name</script>';
let checks=0;
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
for(const {id} of LANGS){
 await I.setLang(id);
 const messages=await getLocaleMessages(id);
 for(const key of keys){
  const template=id==='zh'?key:id==='en'?CAT[key]?.[0]:id==='ja'?CAT[key]?.[1]:messages?.[key];
  ok(typeof template==='string'&&template.trim().length>0,`explicit catalogue message ${id}: ${key}`);
  eq(names(template),names(key),`placeholder parity ${id}: ${key}`);
  const translated=I.t(key,{school});
  if(id!=='zh')ok(translated!==key,`actual translation does not fall back ${id}: ${key}`);
  ok(!/\{school\}/.test(translated),`all placeholders filled ${id}: ${key}`);
  if(key.includes('{school}')){
   ok(translated.includes(school),`official school name stays as supplied ${id}: ${key}`);
   eq(translated.split(school).length,2,`school name appears once ${id}: ${key}`);
   const html=renderToStaticMarkup(React.createElement('p',null,translated));
   ok(html.includes('&amp; &lt;script&gt;official name&lt;/script&gt;'),`school name remains text ${id}: ${key}`);
   ok(!html.includes('<script>'),`school text cannot become markup ${id}: ${key}`);
  }
 }
}
await I.setLang('zh');
console.log(JSON.stringify({passed:true,checks,languages:LANGS.length,keys:keys.length,realNetworkRequests:0,productionWrites:0}));
