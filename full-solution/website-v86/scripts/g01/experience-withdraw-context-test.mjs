// Live G01 finding (2026-11-06): after an experience was withdrawn, the model still copied the earlier
// reply that had been written with it. Owner decision: hide those replies from the AI's context.
// Replies written while an experience was supplied stop reaching the AI once it is withdrawn, or once
// its use in that conversation/task is excluded. The owner's own messages and all saved text stay.
// Isolated SQLite, synthetic provider; no real model call.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createIslandHost } from '../island-test-host.mjs';

let checks = 0, n = 0, body = '';
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; }, ok = (v, m) => { assert.ok(v, m); checks++; };
const op = x => ({ generation: 1, operationId: crypto.randomUUID(), ...x }), hash = t => createHash('sha256').update(t).digest('hex');
let nextText = () => '合成回复' + (++n);
const h = await createIslandHost({ owner: 'g01-exp-withdraw', caller: async b => { body = JSON.stringify(b); const t = nextText(); return { status: 'completed', usage: { input_tokens: 5, output_tokens: 5, total_tokens: 10 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ blocks: [{ kind: 'paragraph', text: t, sourceIds: [], segmentIds: [] }], nextActions: [] }) }] }] }; } });
const req = async (m, p, b) => { const r = await h.http(m, p, b), v = await r.json(); assert.equal(r.status, 200, p + ' ' + JSON.stringify(v.error)); return v; };
const quote = (text, part) => { const start = text.indexOf(part); assert.ok(start >= 0, part); return { start, end: start + part.length, quoteHash: hash(part) }; };
const fields = { title: '时间少时一周只集中一科', context: '时间少又有两科时排计划。', approach: '一周只排一科，另一科顺延。', interpretation: '平均分会两头不完整。', helped: '集中后复习完了。', failed: '平均分时都没完成。', limits: '只来自一次合成经历。', conditions: [{ id: 'c1', kind: 'required', text: '每周可用时间少于5小时' }, { id: 'c2', kind: 'counter', text: '本人要求两科兼顾' }], unknowns: [], counterexamples: [] };
async function experience() {
  let A = (await req('POST', '/temporary-tasks', op({ text: '合成任务A' }))).task;
  A = (await req('POST', `/temporary-tasks/${A.id}/send`, op({ baseVersion: A.version, text: '排计划。' }))).task;
  const art = (await req('POST', `/temporary-tasks/${A.id}/artifacts`, op({ messageId: A.messages.find(x => x.role === 'assistant').id }))).artifact;
  const fb = (await req('POST', '/experiences/feedback', op({ taskId: A.id, artifactId: art.id, revisionId: art.currentRevisionId, text: '合成反馈。', origin: 'owner_report', outcome: 'helped' }))).feedback;
  const E = (await req('POST', '/experiences', op({ feedbackIds: [fb.id], fields }))).experience;
  return (await req('POST', `/experiences/${E.id}/status`, op({ baseVersion: 1, baseStatus: 'candidate', status: 'active', reason: '' }))).experience;
}
const said = '我下周只有4小时，哪科先都行。';
const judgements = (src, text) => [{ conditionId: 'c1', verdict: 'met', evidence: { kind: 'message', sourceId: src, ...quote(text, '只有4小时') } }, { conditionId: 'c2', verdict: 'not_met', evidence: { kind: 'message', sourceId: src, ...quote(text, '哪科先都行') } }];
async function chat(name) {
  const S = (await req('POST', '/selves', op({ name, idea: '合成' }))).self, T = (await req('POST', `/selves/${S.id}/topics`, op({ title: '下周' }))).topic;
  const talk = async text => { const s = (await req('GET', '/world')).selves.find(x => x.id === S.id); const run = (await req('POST', '/runs', op({ selfId: S.id, baseVersion: s.version, kind: 'talk', text, materialIds: [], capabilityPolicy: 'none', topicId: T.id, topicEpoch: T.epoch }))).run; if (run.status === 'ready') await req('POST', `/runs/${run.id}/advance`, op({ expectedIndex: 0 })); return (await req('GET', '/world?topics=1')).events.filter(e => e.runId === run.id); };
  return { S, T, talk };
}
const supplied = () => JSON.parse(JSON.parse(body).input[1].content).experiences;
try {
  // ---- Chat, withdrawal.
  let E = await experience();
  const B = await chat('合成B');
  const b1 = await B.talk(said), u1 = b1.find(e => e.type === 'user');
  let app = (await req('POST', `/experiences/${E.id}/check`, op({ chat: { selfId: B.S.id, topicId: B.T.id }, experienceVersion: E.version, judgements: judgements(u1.id, u1.text) }))).application;
  app = (await req('POST', `/experience-applications/${app.id}/decide`, op({ baseVersion: app.version, decision: 'adopted', reason: '合成' }))).application;
  const withExp = '按经验：这周只排统计，英语顺延。'; nextText = () => withExp;
  const b2 = await B.talk('再排一次。'); nextText = () => '合成回复' + (++n);
  ok(supplied()?.length === 1, 'experience supplied after adoption');
  const reply2 = b2.find(e => e.type === 'speech');
  eq(reply2.text, withExp);
  await B.talk('还有呢？');
  ok(body.includes(withExp), 'while active, the experience-based reply is in history');
  E = (await req('GET', '/experiences?generation=1')).experiences.find(x => x.id === E.id);
  await req('POST', `/experiences/${E.id}/status`, op({ baseVersion: E.version, baseStatus: 'active', status: 'withdrawn', reason: '合成撤回' }));
  await B.talk('请再帮我排一次。');
  eq(supplied(), undefined, 'withdrawn: experience not supplied');
  ok(!body.includes(withExp), 'withdrawn: the reply written with it no longer reaches the AI');
  ok(body.includes('再排一次。'), 'the owner\'s own message from that turn stays');
  ok((await req('GET', '/world?topics=1')).events.some(e => e.id === reply2.id && e.text === withExp), 'the saved reply itself is kept');

  // ---- Chat, exclusion (experience still active).
  const E2 = await experience();
  const D = await chat('合成D');
  const d1 = await D.talk(said), du = d1.find(e => e.type === 'user');
  let app2 = (await req('POST', `/experiences/${E2.id}/check`, op({ chat: { selfId: D.S.id, topicId: D.T.id }, experienceVersion: E2.version, judgements: judgements(du.id, du.text) }))).application;
  app2 = (await req('POST', `/experience-applications/${app2.id}/decide`, op({ baseVersion: app2.version, decision: 'adopted', reason: '合成' }))).application;
  const withExp2 = '按经验D：只排英语。'; nextText = () => withExp2; await D.talk('排一次。'); nextText = () => '合成回复' + (++n);
  await D.talk('然后呢？'); ok(body.includes(withExp2), 'adopted: reply in history');
  app2 = (await req('GET', '/experiences?generation=1')).applications.find(a => a.id === app2.id);
  await req('POST', `/experience-applications/${app2.id}/decide`, op({ baseVersion: app2.version, decision: 'excluded', reason: '合成：不再适用' }));
  await D.talk('再排一次。');
  ok(!body.includes(withExp2), 'excluded here: the reply written with it no longer reaches the AI');
  eq(supplied(), undefined);

  // ---- Temporary task, withdrawal.
  const E3 = await experience();
  let Tk = (await req('POST', '/temporary-tasks', op({ text: '合成任务B' }))).task;
  Tk = (await req('POST', `/temporary-tasks/${Tk.id}/send`, op({ baseVersion: Tk.version, text: said }))).task;
  const tu = Tk.messages.find(x => x.role === 'user');
  let app3 = (await req('POST', `/experiences/${E3.id}/check`, op({ taskId: Tk.id, experienceVersion: E3.version, judgements: judgements(tu.id, tu.text) }))).application;
  app3 = (await req('POST', `/experience-applications/${app3.id}/decide`, op({ baseVersion: app3.version, decision: 'adopted', reason: '合成' }))).application;
  const withExp3 = '按经验T：只排统计。'; nextText = () => withExp3;
  Tk = (await req('POST', `/temporary-tasks/${Tk.id}/send`, op({ baseVersion: Tk.version, text: '再排一次。' }))).task; nextText = () => '合成回复' + (++n);
  Tk = (await req('POST', `/temporary-tasks/${Tk.id}/send`, op({ baseVersion: Tk.version, text: '还有呢？' }))).task;
  ok(body.includes(withExp3), 'task, active: reply in history');
  const e3 = (await req('GET', '/experiences?generation=1')).experiences.find(x => x.id === E3.id);
  await req('POST', `/experiences/${E3.id}/status`, op({ baseVersion: e3.version, baseStatus: 'active', status: 'withdrawn', reason: '合成撤回' }));
  Tk = (await req('GET', `/temporary-tasks/${Tk.id}`)).task;
  Tk = (await req('POST', `/temporary-tasks/${Tk.id}/send`, op({ baseVersion: Tk.version, text: '请再排一次。' }))).task;
  ok(!body.includes(withExp3), 'task, withdrawn: the reply written with it no longer reaches the AI');
  ok(Tk.messages.some(x => x.text === withExp3), 'task: saved reply kept');

  console.log(JSON.stringify({ passed: true, checks, realProviderCalls: 0, scope: 'Withdrawn or excluded experience: replies written with it leave the AI context (chat and task); owner messages and saved text stay.' }));
} finally { h.cleanup(); }
