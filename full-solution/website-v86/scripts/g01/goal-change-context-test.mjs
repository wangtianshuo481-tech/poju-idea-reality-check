// Live G01 finding (2026-11-06): after a goal change was adopted, the owner's message that
// announced it ("今年先不申请；Python暂停两周") was hidden from the AI together with the old goals,
// so the AI planned without knowing anything had changed. The trigger message must stay visible;
// replies based on the old goals stay hidden. Isolated SQLite, synthetic provider.
import assert from 'node:assert/strict';
import { createIslandHost } from '../island-test-host.mjs';

let checks = 0, ctx;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; }, ok = (v, m) => { assert.ok(v, m); checks++; };
const op = x => ({ generation: 1, operationId: crypto.randomUUID(), ...x });
let n = 0;
const reply = () => ({ status: 'completed', usage: { input_tokens: 5, output_tokens: 5, total_tokens: 10 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ blocks: [{ kind: 'paragraph', text: '合成回复' + (++n), sourceIds: [], segmentIds: [] }], nextActions: [] }) }] }] });
const h = await createIslandHost({ owner: 'g01-goal-context', caller: async body => { ctx = JSON.parse(body.input[1].content); return reply(); } });
const req = async (m, p, b) => { const r = await h.http(m, p, b), v = await r.json(); assert.equal(r.status, 200, p + ' ' + JSON.stringify(v.error)); return v; };
const talk = async (S, text) => { const s = (await req('GET', '/world')).selves.find(x => x.id === S.id); const run = (await req('POST', '/runs', op({ selfId: S.id, baseVersion: s.version, kind: 'talk', text, materialIds: [], capabilityPolicy: 'none' }))).run; if (run.status === 'ready') await req('POST', `/runs/${run.id}/advance`, op({ expectedIndex: 0 })); const w = await req('GET', '/world'); return { user: w.events.find(e => e.runId === run.id && e.type === 'user'), speech: w.events.find(e => e.runId === run.id && e.type === 'speech') }; };
const texts = () => ctx.events.map(e => e.text);
try {
  const S = (await req('POST', '/selves', op({ name: '合成条件变化', idea: '合成' }))).self;
  const a = await talk(S, '我在考虑申请人机交互硕士，还没有决定。');
  const b = await talk(S, '我打算每周学Python三小时。');
  const goal = async (src, text, guidance) => (await req('POST', '/memories', op({ selfId: src.selfId, sourceEventId: src.id, text, subject: 'self', kind: 'consideration', guidance }))).memory;
  const G1 = await goal(a.user, '考虑申请人机交互硕士（尚未决定）', { role: 'goal', state: 'considering' });
  const G2 = await goal(b.user, '每周学Python三小时', { role: 'next_step', state: 'confirmed' });
  const before = await talk(S, '帮我排一下这周的学习安排。');
  eq(ctx.memories.map(m => m.text).sort(), [G1.text, G2.text].sort(), 'both goals supplied before the change');
  const newsText = '公司给了我调岗机会，今年先不申请了；Python也先暂停两周。';
  const news = await talk(S, newsText);
  const body = { generation: 1, selfId: S.id, triggerEventId: news.user.id, items: [{ memoryId: G1.id, baseVersion: G1.version, action: 'cancel', reason: '今年先不申请' }, { memoryId: G2.id, baseVersion: G2.version, action: 'pause', reason: '先暂停两周' }] };
  const pv = await req('POST', '/guidance/changes/preview', body);
  await req('POST', '/guidance/changes', op({ ...body, proposalHash: pv.proposalHash, decision: 'adopt' }));

  await talk(S, '帮我排一下这周的学习安排。');
  eq(ctx.memories, [], 'cancelled and paused goals are not supplied');
  ok(texts().includes(newsText), 'the owner\'s message announcing the change is visible to the AI');
  ok(ctx.sourceIds.includes(news.user.id), 'and citable as the owner\'s words');
  ok(!texts().includes(before.speech.text), 'the plan based on the old goals stays hidden');
  ok(!texts().includes(news.speech.text), 'the reply written while the old goals were in context stays hidden');

  // A rejected change keeps everything as it was (nothing extra exposed).
  const S2 = (await req('POST', '/selves', op({ name: '合成未采用', idea: '合成' }))).self;
  const c = await talk(S2, '我在考虑转专业。');
  const G3 = await goal(c.user, '考虑转专业', { role: 'goal', state: 'considering' });
  const n2 = await talk(S2, '我决定不转了。');
  const body2 = { generation: 1, selfId: S2.id, triggerEventId: n2.user.id, items: [{ memoryId: G3.id, baseVersion: G3.version, action: 'cancel', reason: '不转' }] };
  const pv2 = await req('POST', '/guidance/changes/preview', body2);
  await req('POST', '/guidance/changes', op({ ...body2, proposalHash: pv2.proposalHash, decision: 'reject' }));
  await talk(S2, '接下来呢？');
  eq(ctx.memories.map(m => m.text), ['考虑转专业'], 'rejected change: goal still supplied');

  console.log(JSON.stringify({ passed: true, checks, realProviderCalls: 0, scope: 'After an adopted goal change the trigger message stays visible and citable; old-goal replies stay hidden; rejected change leaves goals as they were.' }));
} finally { h.cleanup(); }
