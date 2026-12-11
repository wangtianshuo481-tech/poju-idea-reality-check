import assert from 'node:assert/strict';
import '../b34/ts-hooks.mjs';
const {CATALOG}=await import('../../lib/i18n/catalog.ts');
const {LANGS,translate}=await import('../../lib/i18n/core.ts');
const {getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts');
const keys=[
 "管理任务《{title}》",
 "管理任务",
 "重命名任务",
 "置顶任务",
 "取消置顶",
 "归档任务",
 "恢复任务",
 "删除任务",
 "任务名称已更新。",
 "任务已置顶。",
 "已取消置顶。",
 "任务已归档，可在已归档任务中恢复。",
 "任务已恢复。",
 "任务已删除。",
 "有一项任务操作尚未确认。",
 "继续处理",
 "删除后，这个任务及其对话和成果将无法再打开。共享资料和专业技能不会被删除。",
 "归档后，任务会移到“已归档”，可以随时恢复。",
 "恢复后，任务将重新出现在任务列表中。",
 "给任务起一个容易找到的名称。",
 "置顶后，任务会显示在列表前面。",
 "取消置顶后，任务按最近活动排序。",
 "任务名称",
 "重新载入任务",
 "上次操作结果尚未确认，请先核对。不会重复创建或删除。",
 "稍后处理",
 "正在确认…",
 "确认上次操作",
 "搜索任务",
 "按任务名称搜索",
 "搜索",
 "清除搜索",
 "当前任务",
 "已归档",
 "没有找到匹配的任务。",
 "还没有已归档任务。",
 "归档的任务会保留对话和成果，可随时恢复。",
 "已置顶",
 "没有更多任务。",
 "查看已归档任务",
 "请填写任务名称。",
 "任务已在其他页面更新，请刷新后再试。",
 "这个任务不存在，或不属于当前账户。",
 "备份中的任务管理记录格式不正确。"
];
const slots=text=>[...text.matchAll(/\{(\w+)\}/g)].map(x=>x[1]).sort();
let checks=0;
for(const {id} of LANGS){
 const messages=await getLocaleMessages(id);
 for(const key of keys){
  assert.ok(CATALOG[key],key);checks++;
  const text=id==='zh'?key:id==='en'?CATALOG[key][0]:id==='ja'?CATALOG[key][1]:messages?.[key];
  assert.ok(typeof text==='string'&&text.trim(),id+': '+key);checks++;
  assert.deepEqual(slots(text),slots(key),id+' placeholders: '+key);checks++;
  const rendered=translate(CATALOG,id,key,{title:'Synthetic task'},messages);
  if(slots(key).length){assert.ok(rendered.includes('Synthetic task'),id+' interpolates title');checks++;}
 }
}
console.log(JSON.stringify({checks,languages:LANGS.length,taskManagementKeys:keys.length,localizedLabels:LANGS.length*keys.length}));
