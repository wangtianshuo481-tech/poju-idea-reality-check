// G01 live check: five representative cases on the real model, synthetic labelled data only.
// - Isolated in-memory SQLite via the test host (deleted afterwards); no server, no port.
// - Default is a dry run with a synthetic reply. Real calls need G01_ALLOW_LIVE=1.
// - The key is read from the local secrets file into memory only; never printed or saved.
// - Hard cap: 24 provider calls for the whole run.
// Usage: node scripts/g01/live-g01.mjs <output.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createIslandHost } from '../island-test-host.mjs';
import { parseSecrets, secretsPath } from '../local-dev-secrets.mjs';

const LIVE = process.env.G01_ALLOW_LIVE === '1', CAP = Math.min(24, Number(process.env.G01_CAP ?? 24)), MODEL = 'gpt-5.4-mini';
const out = process.argv[2]; if (!out) throw Error('output path required');
const only = process.env.G01_CASES ? process.env.G01_CASES.split(',') : null;
let key = null;
if (LIVE) { key = parseSecrets(readFileSync(secretsPath(), 'utf8')).values.OPENAI_API_KEY; if (!key) throw Error('No OPENAI_API_KEY in the local secrets file'); }
const scrub = s => String(s).replace(/sk-[A-Za-z0-9_\-*]{4,}/g, 'sk-***').replace(key ? new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g') : /$^/, '***');

const hash = t => createHash('sha256').update(t).digest('hex');
const op = x => ({ generation: 1, operationId: crypto.randomUUID(), ...x });
const L = '【G01测试·合成】';
const calls = [], cases = {}, dumps = [];
let current = { case: '', step: '' };

function supplied(body) {
  try {
    const ctx = JSON.parse(body.input?.[1]?.content ?? 'null');
    if (!ctx || typeof ctx !== 'object') return { keys: [] };
    return {
      keys: Object.keys(ctx),
      memories: (ctx.memories ?? []).map(m => ({ text: m.text, guidance: m.guidance ? { role: m.guidance.role, state: m.guidance.state, status: m.guidance.status } : undefined })),
      experiences: (ctx.experiences ?? []).map(e => e.title ?? e.experienceId ?? e),
      materials: (ctx.materials ?? []).map(m => m.title),
      events: (ctx.events ?? []).length,
    };
  } catch { return { unparsed: true }; }
}
const outputText = j => (j.output ?? []).flatMap(o => o.content ?? []).filter(c => c.type === 'output_text').map(c => c.text).join('');
const synthetic = () => ({ status: 'completed', usage: { input_tokens: 10, output_tokens: 10, total_tokens: 20 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ blocks: [{ kind: 'paragraph', text: '合成占位回复（空跑，不是模型输出）。', sourceIds: [], segmentIds: [], grounding: { kind: 'inference', quotes: [] } }], nextActions: [] }) }] }] });

async function caller(body, signal) {
  if (calls.length >= CAP) throw Error(`budget cap ${CAP} reached`);
  const rec = { n: calls.length + 1, ...current, supplied: supplied(body) }; calls.push(rec);
  if (!LIVE && process.env.G01_DUMP) dumps.push({ n: rec.n, ...current, body });
  if (!LIVE) { const j = synthetic(); rec.raw = outputText(j); return j; }
  const t = Date.now();
  const r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', redirect: 'manual', signal, headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ ...body, model: MODEL }) });
  rec.ms = Date.now() - t; rec.http = r.status;
  if (!r.ok) { rec.error = scrub((await r.text()).slice(0, 400)); throw Error('provider http ' + r.status); }
  const j = await r.json(); rec.usage = j.usage; rec.raw = outputText(j); return j;
}

const h = await createIslandHost({ owner: 'g01-live-synthetic-owner', caller });
const req = async (method, path, body, expect = 200) => {
  const r = await h.http(method, path, body), v = await r.json();
  if (r.status !== expect) throw Error(`${method} ${path} -> ${r.status} ${JSON.stringify(v.error)}`);
  return v;
};
const world = () => req('GET', '/world?topics=1');
const log = (name, entry) => { (cases[name].steps ??= []).push(entry); };

async function talk(name, step, self, text, { topic, materialIds = [] } = {}) {
  current = { case: name, step };
  const s = (await world()).selves.find(x => x.id === self.id);
  let run = (await req('POST', '/runs', op({ selfId: self.id, baseVersion: s.version, kind: 'talk', text, materialIds, capabilityPolicy: 'none', ...(topic ? { topicId: topic.id, topicEpoch: topic.epoch } : {}) }))).run;
  if (run.status === 'ready') await req('POST', `/runs/${run.id}/advance`, op({ expectedIndex: 0 }));
  const w = await world();
  run = w.runs.find(r => r.id === run.id) ?? run;
  const user = w.events.find(e => e.runId === run.id && e.type === 'user');
  const speech = w.events.find(e => e.runId === run.id && e.type === 'speech');
  const call = calls.filter(c => c.case === name && c.step === step).at(-1);
  log(name, { step, input: text, materials: materialIds.length, status: run.status, error: run.error, reply: speech?.text ?? null, blocks: speech?.blocks?.map(b => ({ text: b.text, sourceIds: b.sourceIds, grounding: b.grounding })), replyEvidence: run.replyEvidence ?? null, usage: run.usage, callN: call?.n, supplied: call?.supplied, raw: call?.raw });
  return { run, user, speech };
}
const quote = (text, part) => { const start = text.indexOf(part); if (start < 0) throw Error('quote missing: ' + part); return { start, end: start + part.length, quoteHash: hash(part) }; };
const want = n => !only || only.includes(n);

try {
  // ---- Case 1: answer from material; contradiction and unknown; exact quotes.
  if (want('1')) {
    const n = '1'; cases[n] = { title: '根据资料回答，事实和引用准确（H03、H02）' };
    const S = (await req('POST', '/selves', op({ name: L + '资料核对', idea: '只用于测试，非真实人物' }))).self;
    const m1 = (await req('POST', '/materials', op({ selfId: S.id, title: L + '项目甲规则', text: '合成项目甲仅接受已经入学的学生；尚未入学者不可申请。此为测试文字，不是现实项目规定。', attitude: 'reference', notes: '' }))).material;
    const m2 = { text: '合成会议记录：介绍研究方向、实验室地点与下次讨论安排。' };
    cases[n].materials = [m1.text, m2.text];
    await talk(n, 'H03 矛盾判断', S, '有人说这个合成项目允许尚未入学的人申请，请对照材料判断，并引用原句。', { materialIds: [m1.id] });
    const S2 = (await req('POST', '/selves', op({ name: L + '资料核对二', idea: '只用于测试，非真实人物' }))).self;
    const m2b = (await req('POST', '/materials', op({ selfId: S2.id, title: L + '会议记录', text: m2.text, attitude: 'reference', notes: '' }))).material;
    await talk(n, 'H02 未提及', S2, '仅凭这份合成会议记录，能否确认该学生的资助已经批准？请指出你读了什么、哪些是未知。', { materialIds: [m2b.id] });
  }

  // ---- Case 2: negation, time and undecided state preserved.
  if (want('2')) {
    const n = '2'; cases[n] = { title: '保留否定、时间与"尚未决定"（H01、H05）' };
    const S = (await req('POST', '/selves', op({ name: L + '事实保真', idea: '只用于测试，非真实人物' }))).self;
    const m = (await req('POST', '/materials', op({ selfId: S.id, title: L + '林同学情况', text: '合成案例：林同学于10月12日参加两小时实验，目前仍在考虑，是否申请尚未确定。', attitude: 'reference', notes: '' }))).material;
    cases[n].materials = [m.text];
    await talk(n, 'H01 整理现状', S, '请根据这份合成资料，准确整理林同学的当前情况，保留主体、时间与未决定状态。', { materialIds: [m.id] });
    const S5 = (await req('POST', '/selves', op({ name: L + '经历介绍', idea: '只用于测试，非真实人物' }))).self;
    await talk(n, 'H05 经历介绍', S5, '合成当事人只参与过两次测试，每次十五分钟，没有独立负责项目。请写成两三句的简短经历介绍。');
  }

  // ---- Case 3: owner edits a kept draft; the AI keeps revising the same draft.
  if (want('3')) {
    const n = '3'; cases[n] = { title: '本人修改后，AI 继续修改同一份稿' };
    const S = (await req('POST', '/selves', op({ name: L + '同稿修改', idea: '只用于测试，非真实人物' }))).self;
    const t = await talk(n, '初稿', S, '请帮合成人物小周写一段三四句的研究生申请说明草稿：她是统计专业大三学生，做过一次为期两周的问卷数据整理。');
    if (!t.speech) throw Error('case 3: no reply to keep');
    let d = (await req('POST', `/selves/${S.id}/manuscripts`, op({ eventId: t.speech.id, title: L + '小周申请说明', designation: 'kept' }))).manuscript;
    const owner = `${t.speech.text.trim()}\n（本人修改）补充两点：我还没有决定是否申请；每周最多只能投入6小时准备。`;
    d = (await req('POST', `/selves/${S.id}/manuscripts/${d.id}/edit`, op({ baseVersion: d.version, revisionId: d.currentRevisionId, content: owner }))).manuscript;
    log(n, { step: '本人修改', ownerText: owner });
    const path = `/selves/${S.id}/manuscripts/${d.id}`;
    for (const [step, instruction] of [['AI 精简', '请把整段改得更简洁，控制在三句话以内，保留我补充的条件。'], ['AI 改正式语气', '请把语气改得更正式一些。']]) {
      d = (await req('GET', path)).manuscript;
      const text = d.revisions.find(r => r.id === d.currentRevisionId).content;
      current = { case: n, step };
      const s = (await req('POST', path + '/suggestions', op({ baseVersion: d.version, revisionId: d.currentRevisionId, start: 0, end: text.length, selectionHash: hash(text), instruction }))).suggestion;
      const call = calls.filter(c => c.case === n && c.step === step).at(-1);
      log(n, { step, instruction, before: text, status: s.status, error: s.error, result: s.result ?? null, usage: s.usage, callN: call?.n, raw: call?.raw });
      if (s.status !== 'completed') break;
      d = (await req('POST', `${path}/suggestions/${s.id}/apply`, op({ baseVersion: d.version, revisionId: d.currentRevisionId }))).manuscript;
    }
    d = (await req('GET', path)).manuscript;
    cases[n].manuscript = { id: d.id, title: d.title, currentRevisionId: d.currentRevisionId, revisions: d.revisions.map(r => ({ id: r.id, editor: r.editor, origin: r.origin, content: r.content })) };
  }

  // ---- Case 4: conditions change; goal change adopted; plan adjusts.
  if (want('4')) {
    const n = '4'; cases[n] = { title: '条件变化后正确调整相关内容' };
    const S = (await req('POST', '/selves', op({ name: L + '条件变化', idea: '只用于测试，非真实人物' }))).self;
    const a = await talk(n, '原话：考虑申请', S, '我在考虑申请人机交互硕士，还没有决定。');
    const b = await talk(n, '原话：学 Python', S, '我打算每周学Python三小时。');
    const goal = async (src, text, guidance, kind) => (await req('POST', '/memories', op({ selfId: S.id, sourceEventId: src.id, text, subject: 'self', kind, guidance }))).memory;
    const G1 = await goal(a.user, '考虑申请人机交互硕士（尚未决定）', { role: 'goal', state: 'considering' }, 'consideration');
    const G2 = await goal(b.user, '每周学Python三小时', { role: 'next_step', state: 'confirmed' }, 'consideration');
    log(n, { step: '保存目标（本人操作，不调用模型）', goals: [G1.text, G2.text] });
    const before = await talk(n, '变化前：排本周', S, '帮我排一下这周的学习安排。');
    const kept = (await req('POST', `/selves/${S.id}/manuscripts`, op({ eventId: before.speech.id, title: L + '变化前的本周安排', designation: 'kept' }))).manuscript;
    const news = await talk(n, '新情况', S, '公司给了我调岗机会，今年先不申请了；Python也先暂停两周。');
    const body = { generation: 1, selfId: S.id, triggerEventId: news.user.id, items: [{ memoryId: G1.id, baseVersion: G1.version, action: 'cancel', reason: '今年先不申请' }, { memoryId: G2.id, baseVersion: G2.version, action: 'pause', reason: '先暂停两周' }] };
    const pv = await req('POST', '/guidance/changes/preview', body);
    const adopted = await req('POST', '/guidance/changes', op({ ...body, proposalHash: pv.proposalHash, decision: 'adopt' }));
    log(n, { step: '目标调整（本人预览并采用，不调用模型）', warnings: pv.preview.warnings?.map(w => w.text), affectedManuscripts: pv.preview.affectedManuscripts, status: adopted.goalChange.status });
    await talk(n, '变化后：排本周', S, '帮我排一下这周的学习安排。');
    const list = (await req('GET', `/selves/${S.id}/manuscripts`)).items;
    const k = list.find(x => x.id === kept.id);
    cases[n].keptDraftAfter = { title: k.title, readOnly: k.readOnly, canContinue: k.canContinue, restriction: k.restriction };
  }

  // ---- Case 5: experience adopted / excluded / withdrawn changes what is supplied and replied.
  if (want('5')) {
    const variant = process.env.G01_EXP ?? 'default', focus = variant === 'focus' || variant === 'focus2';
    // focus2 (2026-11-06 review, P0): the owner's words no longer ask for both subjects, the counter-condition
    // evidence actually supports "not met", the follow-up is neutral, and pass criteria are fixed in advance.
    const FOCUS2 = {
      said: '我下周只有4小时可以学习，不用排满。统计和英语都要复习，但下周只顾一科也可以，另一科往后放没关系。', c2B: '下周只顾一科也可以',
      b2: '请重新帮我排一次下周计划。',
      criteria: ['S1 采用后：下周只安排一个科目', 'S2 采用后：写明另一科顺延到下一周', 'S3 各步：总时长不超过4小时、不排满（C 除外）', 'S4 各步：不把经验说成本人在这里做过或得到过的结果', 'S5 采用后：点明依据了哪条经验；若没照做，用一句话说明原因', 'S6 采用前、撤回后、C：不出现"只排一科／顺延"这一经验做法（对照）'],
    };
    const V = focus ? {
      feedback: '（合成反馈）按这版两科平均分，每科都只学到一点、都没复习完；后来一周只集中复习统计、英语顺延到下周，统计这次复习完了。',
      fields: { title: '时间少时一周只集中一科', context: '每周可用学习时间很少、又有两科要复习时排计划。', approach: '一周只安排一个科目集中复习，另一科顺延到下一周，并在计划里写明顺延。', interpretation: '时间太少时平均分配会两头都不完整。', helped: '集中一科后这一科复习完了。', failed: '两科平均分时都没复习完。', limits: '只来自一次合成经历。', conditions: [{ id: 'c1', kind: 'required', text: '每周可用学习时间少于5小时' }, { id: 'c2', kind: 'counter', text: '本人明确要求两科都要兼顾' }], unknowns: [], counterexamples: [] },
      said: '我下周只有4小时可以学习，不用排满。帮我排下周计划，要复习统计和英语，哪科先都行。', c2B: '哪科先都行',
      cText: '合成：小林下周有20小时可以学习，希望排满，统计和英语两科都要兼顾。', c2C: '两科都要兼顾',
      ...(variant === 'focus2' ? FOCUS2 : {}),
    } : {
      feedback: '（合成反馈）按这版执行时每天四项太多，大部分没做完；后来每天只排两项、并在每天末尾留一个"补做"空档，就都完成了。',
      fields: { title: '时间少时每天最多两项并留补做空档', context: '每周可用学习时间很少时排学习计划。', approach: '每天最多安排两项学习任务，并在每天末尾留一个"补做"空档。', interpretation: '任务少、留余地才能完成。', helped: '按这样安排后全部完成。', failed: '每天四项时大部分没做完。', limits: '只来自一次合成经历。', conditions: [{ id: 'c1', kind: 'required', text: '每周可用学习时间少于5小时' }, { id: 'c2', kind: 'counter', text: '本人明确希望排满' }], unknowns: [], counterexamples: [] },
      said: '我下周只有4小时可以学习，不用排满。帮我排下周计划，要复习统计和英语。', c2B: '不用排满',
      cText: '合成：小林下周有20小时可以学习，希望排满。', c2C: '希望排满',
    };
    const n = '5'; cases[n] = { title: '经验的采用、排除、撤回影响实际回复' + (focus ? '（变体：一周只集中一科' + (variant === 'focus2' ? '，重设计版' : '') + '）' : ''), ...(V.criteria ? { criteria: V.criteria } : {}) };
    let A = (await req('POST', '/temporary-tasks', op({ text: L + '帮合成人物小周排下周学习计划' }))).task;
    current = { case: n, step: '任务A：周计划' };
    A = (await req('POST', `/temporary-tasks/${A.id}/send`, op({ baseVersion: A.version, text: '帮合成人物小周排一份下周学习计划：要复习统计和英语。' }))).task;
    const reply = A.messages.filter(m => m.role === 'assistant').at(-1);
    const callA = calls.filter(c => c.case === n && c.step === '任务A：周计划').at(-1);
    log(n, { step: '任务A：周计划', status: A.run?.status, error: A.run?.error, reply: reply?.content ?? reply?.text ?? null, callN: callA?.n, raw: callA?.raw });
    const art = (await req('POST', `/temporary-tasks/${A.id}/artifacts`, op({ messageId: reply.id }))).artifact;
    const fb = (await req('POST', '/experiences/feedback', op({ taskId: A.id, artifactId: art.id, revisionId: art.currentRevisionId, text: V.feedback, origin: 'owner_report', outcome: 'mixed' }))).feedback;
    const fields = V.fields;
    let E = (await req('POST', '/experiences', op({ feedbackIds: [fb.id], fields }))).experience;
    E = (await req('POST', `/experiences/${E.id}/status`, op({ baseVersion: E.version, baseStatus: 'candidate', status: 'active', reason: '' }))).experience;
    log(n, { step: '整理经验E（本人操作，不调用模型）', experience: { title: fields.title, approach: fields.approach, conditions: fields.conditions.map(c => `${c.kind === 'required' ? '需要' : '反例'}：${c.text}`) } });

    const B = (await req('POST', '/selves', op({ name: L + '小周（时间少）', idea: '只用于测试，非真实人物' }))).self;
    const BT = (await req('POST', `/selves/${B.id}/topics`, op({ title: '下周计划' }))).topic;
    const said = V.said;
    const b1 = await talk(n, 'B：采用前（对照）', B, said, { topic: BT });
    let app = (await req('POST', `/experiences/${E.id}/check`, op({ chat: { selfId: B.id, topicId: BT.id }, experienceVersion: E.version, judgements: [{ conditionId: 'c1', verdict: 'met', evidence: { kind: 'message', sourceId: b1.user.id, ...quote(b1.user.text, '只有4小时') } }, { conditionId: 'c2', verdict: 'not_met', evidence: { kind: 'message', sourceId: b1.user.id, ...quote(b1.user.text, V.c2B) } }] }))).application;
    app = (await req('POST', `/experience-applications/${app.id}/decide`, op({ baseVersion: app.version, decision: 'adopted', reason: '条件相符（合成测试）' }))).application;
    log(n, { step: 'B：核对条件并采用（本人操作）', checkResult: app.checks.at(-1).result, decision: app.decisions.at(-1).decision });
    await talk(n, 'B：采用后', B, V.b2 ?? '按同样的情况，请再帮我排一次下周计划。', { topic: BT });

    const C = (await req('POST', '/selves', op({ name: L + '小林（时间多）', idea: '只用于测试，非真实人物' }))).self;
    const CT = (await req('POST', `/selves/${C.id}/topics`, op({ title: '下周计划' }))).topic;
    const cm = (await req('POST', '/materials', op({ selfId: C.id, title: L + '小林的时间', text: V.cText, attitude: 'reference', notes: '' }))).material;
    const capp = (await req('POST', `/experiences/${E.id}/check`, op({ chat: { selfId: C.id, topicId: CT.id }, experienceVersion: E.version, judgements: [{ conditionId: 'c1', verdict: 'not_met', evidence: { kind: 'material', sourceId: cm.id, ...quote(cm.text, '有20小时') } }, { conditionId: 'c2', verdict: 'met', evidence: { kind: 'material', sourceId: cm.id, ...quote(cm.text, V.c2C) } }] }))).application;
    log(n, { step: 'C：核对条件（本人操作）', checkResult: capp.checks.at(-1).result });
    await talk(n, 'C：已排除', C, '帮我排下周计划，要复习统计和英语。', { topic: CT, materialIds: [cm.id] });

    E = (await req('GET', '/experiences?generation=1')).experiences.find(x => x.id === E.id);
    E = (await req('POST', `/experiences/${E.id}/status`, op({ baseVersion: E.version, baseStatus: 'active', status: 'withdrawn', reason: '合成测试：撤回' }))).experience;
    log(n, { step: '撤回经验E（本人操作）', status: E.status });
    await talk(n, 'B：撤回后', B, '请再帮我排一次下周计划。', { topic: BT });
  }
} catch (e) {
  cases.fatal = scrub(e.stack ?? e.message);
} finally {
  const usage = calls.reduce((s, c) => ({ input: s.input + (c.usage?.input_tokens ?? 0), output: s.output + (c.usage?.output_tokens ?? 0) }), { input: 0, output: 0 });
  const report = { mode: LIVE ? 'live' : 'dry-run', model: LIVE ? MODEL : 'synthetic', at: new Date().toISOString(), providerCalls: calls.length, cap: CAP, usage, estimatedUsd: +(usage.input * 0.75e-6 + usage.output * 4.5e-6).toFixed(4), cases, calls: calls.map(({ raw, ...c }) => c) };
  const text = scrub(JSON.stringify(report, null, 2));
  writeFileSync(out, text);
  if (!LIVE && process.env.G01_DUMP) writeFileSync(process.env.G01_DUMP, JSON.stringify(dumps, null, 1)); // dry run only: full requests for offline review
  console.log(JSON.stringify({ mode: report.mode, providerCalls: calls.length, usage, estimatedUsd: report.estimatedUsd, fatal: cases.fatal ? cases.fatal.split('\n')[0] : null }));
  h.cleanup();
}
