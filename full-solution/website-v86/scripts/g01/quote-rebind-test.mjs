// Live G01 findings (2026-11-06), reproduced with the real model's output shapes:
// - this turn's words quoted exactly but labelled with another id -> bound to this turn's input;
// - system narration ("你留下了一个想探索的自己。", run action notes) is no longer citable;
// - an inference block's unlocatable supporting quote is dropped instead of discarding the reply;
// - material text claimed as the owner's words is still refused (existing rule).
// Still refused: invented quotes and AI text claimed as the owner's words.
// Isolated SQLite, synthetic provider; no real model call.
import assert from 'node:assert/strict';
import { createIslandHost } from '../island-test-host.mjs';

let checks = 0, next;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; }, ok = (v, m) => { assert.ok(v, m); checks++; };
const op = x => ({ generation: 1, operationId: crypto.randomUUID(), ...x });
const reply = blocks => ({ status: 'completed', usage: { input_tokens: 5, output_tokens: 5, total_tokens: 10 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ blocks, nextActions: [] }) }] }] });
const para = (text, sourceIds = [], grounding) => ({ kind: 'paragraph', text, sourceIds, segmentIds: [], ...(grounding ? { grounding } : {}) });
let ctx, schema;
const h = await createIslandHost({ owner: 'g01-quote-rebind', caller: async body => { ctx = JSON.parse(body.input[1].content); schema = body.text?.format?.schema; return next(ctx); } });
const req = async (m, p, b) => (await (await h.http(m, p, b)).json());
const talk = async (S, text, materialIds = []) => { const s = (await req('GET', '/world')).selves.find(x => x.id === S.id); const run = (await req('POST', '/runs', op({ selfId: S.id, baseVersion: s.version, kind: 'talk', text, materialIds, capabilityPolicy: 'none' }))).run; if (run.status === 'ready') await req('POST', `/runs/${run.id}/advance`, op({ expectedIndex: 0 })); return run; };
const quoteOf = run => run.replyEvidence.blocks.flatMap(b => b.grounding?.quotes ?? []);
try {
  const S = (await req('POST', '/selves', op({ name: '合成引用测试', idea: '合成' }))).self;

  // 0. A fresh Self: the only history is system narration, which is no longer citable.
  next = () => reply([para('好的。')]);
  await talk(S, '你好。');
  const change = (await req('GET', '/world')).events.find(e => e.type === 'change' && e.selfId === S.id);
  ok(change && ctx.events.some(e => e.id === change.id), 'narration is still visible as history');
  ok(!ctx.sourceIds.includes(change.id), 'narration is not offered as a quote source');
  const action = (await req('GET', '/world')).events.find(e => e.type === 'action' && e.selfId === S.id);

  // 1. Live shape: this turn's words quoted exactly, labelled with another supplied id.
  const said = '合成当事人只参与过两次测试，每次十五分钟，没有独立负责项目。请写成两三句的简短经历介绍。';
  const quoted = '合成当事人只参与过两次测试，每次十五分钟，没有独立负责项目。';
  next = c => { const earlier = c.events.find(e => e.type === 'user').id; return reply([para('合成当事人曾参与过两次测试，每次约十五分钟；没有独立负责过项目。', [earlier], { kind: 'owner_statement', quotes: [{ sourceId: earlier, text: quoted }] })]); };
  let run = await talk(S, said);
  ok(action && !ctx.sourceIds.includes(action.id), 'run action notes are not citable either');
  eq(run.status, 'ready', 'reply is kept: ' + JSON.stringify(run.error));
  let q = quoteOf(run)[0];
  eq([q.sourceId, q.sourceKind], [null, 'input'], 'recorded as this turn\'s own words, not the wrong id');
  const user = (await req('GET', '/world')).events.find(e => e.runId === run.id && e.type === 'user');
  eq(user.text.slice(q.start, q.end), quoted, 'stored range points at the exact words');

  // 2. Invented owner quote: still refused.
  next = c => { const earlier = c.events.find(e => e.type === 'user').id; return reply([para('x', [earlier], { kind: 'owner_statement', quotes: [{ sourceId: earlier, text: '我独立负责过三个项目。' }] })]); };
  run = await talk(S, '请再简短一点。');
  eq([run.status, run.error?.code], ['failed', 'quote_not_exact'], 'invented quote still refused');

  // 3. Earlier AI words claimed as the owner's: still refused.
  const ai = 'AI旧话：每周可以投入十小时。';
  next = () => reply([para(ai)]);
  await talk(S, '随便说一句。');
  next = c => { const sp = c.events.find(e => e.type === 'speech' && e.text === ai).id; return reply([para('y', [sp], { kind: 'owner_statement', quotes: [{ sourceId: sp, text: '每周可以投入十小时' }] })]); };
  run = await talk(S, '我每周有多少时间？');
  eq(run.status, 'ready', JSON.stringify(run.error)); eq(run.replyEvidence.blocks[0].grounding.kind, 'inference', 'AI words are never recorded as the owner\'s words: saved as an inference'); eq(quoteOf(run)[0].sourceKind, 'ai');

  // 4. Inference block with an unlocatable supporting quote (live case 5: it quoted the experience title).
  next = () => reply([para('建议每天最多两项，并留补做空档。', [], { kind: 'inference', quotes: [{ sourceId: null, text: '时间少时每天最多两项并留补做空档。' }] })]);
  run = await talk(S, '帮我排下周。');
  eq(run.status, 'ready', 'inference reply kept: ' + JSON.stringify(run.error));
  eq(run.replyEvidence.blocks[0].grounding, { kind: 'inference', quotes: [] }, 'the unverifiable quote is dropped, nothing unverified stored');

  // 5. "Owner's words" that are verbatim material text (live case 5, Self C): the existing rule
  //    (b13/quote-location-test) refuses this; kept unchanged pending the owner's decision.
  const m = (await req('POST', '/materials', op({ selfId: S.id, title: '合成资料', text: '合成：小林下周有20小时可以学习，希望排满。', attitude: 'reference', notes: '' }))).material;
  next = () => reply([para('按20小时排满。', [m.id], { kind: 'owner_statement', quotes: [{ sourceId: m.id, text: '合成：小林下周有20小时可以学习，希望排满。' }] })]);
  run = await talk(S, '帮我排下周计划。', [m.id]);
  eq(run.status, 'ready', JSON.stringify(run.error)); eq(run.replyEvidence.blocks[0].grounding.kind, 'inference', 'material text is not recorded as the owner\'s words: saved as an inference'); eq(quoteOf(run)[0].sourceKind, 'source');

  // 6. Material quoted correctly: unchanged.
  next = () => reply([para('材料说20小时。', [m.id], { kind: 'source_statement', quotes: [{ sourceId: m.id, text: '下周有20小时' }] })]);
  run = await talk(S, '我下周有多少时间？', [m.id]);
  eq([run.status, quoteOf(run)[0].sourceKind], ['ready', 'source']);

  console.log(JSON.stringify({ passed: true, checks, realProviderCalls: 0, scope: 'Grounding after live G01: wrong-id quotes of this turn bind to input; narration not citable; inference drops unverifiable quotes; invented quotes, material-as-owner and AI-as-owner still refused.' }));
} finally { h.cleanup(); }
