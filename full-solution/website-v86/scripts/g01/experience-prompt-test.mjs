// 2026-11-06 review (P1): the experience instruction is no longer optional-sounding. It states that the
// owner's explicit requests win (and the reply says so in one sentence), otherwise the approach is followed
// and named; the model also sees the owner's own verdict for each condition. Chat and temporary-task paths.
// Isolated SQLite, synthetic provider; no real model call.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createIslandHost } from '../island-test-host.mjs';

let checks = 0, body;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; }, ok = (v, m) => { assert.ok(v, m); checks++; };
const op = x => ({ generation: 1, operationId: crypto.randomUUID(), ...x }), hash = t => createHash('sha256').update(t).digest('hex');
const h = await createIslandHost({ owner: 'g01-exp-prompt', caller: async b => { body = b; return { status: 'completed', usage: { input_tokens: 5, output_tokens: 5, total_tokens: 10 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ blocks: [{ kind: 'paragraph', text: '合成回复', sourceIds: [], segmentIds: [] }], nextActions: [] }) }] }] }; } });
const req = async (m, p, b) => { const r = await h.http(m, p, b), v = await r.json(); assert.equal(r.status, 200, p + ' ' + JSON.stringify(v.error)); return v; };
const quote = (text, part) => { const start = text.indexOf(part); assert.ok(start >= 0, part); return { start, end: start + part.length, quoteHash: hash(part) }; };
const fields = { title: '时间少时一周只集中一科', context: '时间少又有两科时排计划。', approach: '一周只排一科，另一科顺延到下一周，并写明顺延。', interpretation: '平均分会两头不完整。', helped: '集中后复习完了。', failed: '平均分时都没复习完。', limits: '只来自一次合成经历。', conditions: [{ id: 'c1', kind: 'required', text: '每周可用时间少于5小时' }, { id: 'c2', kind: 'counter', text: '本人明确要求两科都要兼顾' }], unknowns: [], counterexamples: [] };
const sys = () => body.input[0].content, ctx = () => JSON.parse(body.input[1].content);
async function experience() {
  let A = (await req('POST', '/temporary-tasks', op({ text: '合成任务A' }))).task;
  A = (await req('POST', `/temporary-tasks/${A.id}/send`, op({ baseVersion: A.version, text: '排计划。' }))).task;
  const art = (await req('POST', `/temporary-tasks/${A.id}/artifacts`, op({ messageId: A.messages.find(x => x.role === 'assistant').id }))).artifact;
  const fb = (await req('POST', '/experiences/feedback', op({ taskId: A.id, artifactId: art.id, revisionId: art.currentRevisionId, text: '合成反馈原文：两科平均分都没完成。', origin: 'owner_report', outcome: 'helped' }))).feedback;
  const E = (await req('POST', '/experiences', op({ feedbackIds: [fb.id], fields }))).experience;
  return (await req('POST', `/experiences/${E.id}/status`, op({ baseVersion: 1, baseStatus: 'candidate', status: 'active', reason: '' }))).experience;
}
const said = '我下周只有4小时，统计和英语下周只顾一科也可以。';
const judgements = (src, text) => [{ conditionId: 'c1', verdict: 'met', evidence: { kind: 'message', sourceId: src, ...quote(text, '只有4小时') } }, { conditionId: 'c2', verdict: 'not_met', evidence: { kind: 'message', sourceId: src, ...quote(text, '只顾一科也可以') } }];
function expectRules(where) {
  const s = sys();
  ok(s.includes('使用规则') && s.includes('明确要求优先') && s.includes('没有按该经验做及原因') && s.includes('点明依据了哪条经验'), where + ': conflict rule, explain-when-not-applied and name-when-applied are in the instruction');
  ok(!s.includes('不适用时可以不用'), where + ': the optional-sounding wording is gone');
  const e = ctx().experiences[0];
  eq(e.conditions.map(c => [c.kind, c.ownerVerdict]), [['required', 'met'], ['counter', 'not_met']], where + ': owner verdicts supplied per condition');
  ok(!JSON.stringify(ctx()).includes('合成反馈原文') && !JSON.stringify(e).includes('只有4小时'), where + ': no feedback text and no quoted evidence text in the experience entry');
}
try {
  // ---- Chat
  const E = await experience();
  const S = (await req('POST', '/selves', op({ name: '合成B', idea: '合成' }))).self, T = (await req('POST', `/selves/${S.id}/topics`, op({ title: '下周' }))).topic;
  const talk = async text => { const s = (await req('GET', '/world')).selves.find(x => x.id === S.id); const run = (await req('POST', '/runs', op({ selfId: S.id, baseVersion: s.version, kind: 'talk', text, materialIds: [], capabilityPolicy: 'none', topicId: T.id, topicEpoch: T.epoch }))).run; if (run.status === 'ready') await req('POST', `/runs/${run.id}/advance`, op({ expectedIndex: 0 })); return (await req('GET', '/world?topics=1')).events.filter(e => e.runId === run.id); };
  const u = (await talk(said)).find(e => e.type === 'user');
  ok(!sys().includes('使用规则'), 'no experience instruction before adoption');
  let app = (await req('POST', `/experiences/${E.id}/check`, op({ chat: { selfId: S.id, topicId: T.id }, experienceVersion: E.version, judgements: judgements(u.id, u.text) }))).application;
  await req('POST', `/experience-applications/${app.id}/decide`, op({ baseVersion: app.version, decision: 'adopted', reason: '合成' }));
  await talk('请重新帮我排一次下周计划。');
  expectRules('chat');

  // ---- Temporary task
  const E2 = await experience();
  let Tk = (await req('POST', '/temporary-tasks', op({ text: '合成任务B' }))).task;
  Tk = (await req('POST', `/temporary-tasks/${Tk.id}/send`, op({ baseVersion: Tk.version, text: said }))).task;
  const tu = Tk.messages.find(x => x.role === 'user');
  let app2 = (await req('POST', `/experiences/${E2.id}/check`, op({ taskId: Tk.id, experienceVersion: E2.version, judgements: judgements(tu.id, tu.text) }))).application;
  await req('POST', `/experience-applications/${app2.id}/decide`, op({ baseVersion: app2.version, decision: 'adopted', reason: '合成' }));
  Tk = (await req('POST', `/temporary-tasks/${Tk.id}/send`, op({ baseVersion: Tk.version, text: '请重新排一次。' }))).task;
  expectRules('task');

  console.log(JSON.stringify({ passed: true, checks, realProviderCalls: 0, scope: 'Experience instruction: owner requests win with a one-sentence reason, otherwise follow and name the experience; owner verdicts per condition supplied; no feedback or quoted evidence text; chat and task paths. Real-model behaviour not verified here.' }));
} finally { h.cleanup(); }
