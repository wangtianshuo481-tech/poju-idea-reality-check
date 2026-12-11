import assert from 'node:assert/strict';
import {createUnifiedHost, reply} from '../b34/unified-host.mjs';

const owner = 'history-owner';
const other = 'another-history-owner';
const originalTime = '2026-11-20T09:00:00.000Z';
const tiedTime = '2026-11-20T10:00:00.000Z';
const savedTime = '2026-11-20T12:00:00.000Z';
let now = Date.parse(originalTime);
let modelCalls = 0;
const host = await createUnifiedHost({owner, clock: {now: () => now}});
const history = '/workspace?view=history';
const pagePath = cursor => history + '&' + new URLSearchParams({after: cursor});
const post = (path, body, idem) => host.ok('POST', path, body, {idem});
const taskKey = row => (row.custom ? 'task:' : 'plan:') + row.id;
const fixtureId = i => 'fixture-' + String(i).padStart(3, '0');

try {
  host.state.env.pojuai = 'synthetic';
  host.state.env.ISLAND_ALLOWED_ACCOUNTS = [owner, other].join(',');
  await host.ok('PUT', '/settings/budget', {
    version: 0, config: {version: 0, currency: 'USD', runLimit: 100000, monthlyLimit: 5000000, updatedAt: null,
      prices: [{model: 'synthetic-test-model', currency: 'USD', inputPerMillion: 750000, cachedInputPerMillion: null,
        outputPerMillion: 4500000, searchPerCall: null, source: 'Synthetic test fixture', checkedOn: '2026-11-20'}]},
  });
  host.setDeps({caller: async () => {
    modelCalls++;
    return reply({mode: 'explain', explanation: 'Review the letter.', nextAction: 'Confirm your signature.',
      checkQuestion: '', citations: [], action: 'finish', args: {kind: null, query: '', sourceId: ''},
      deliverables: [{kind: 'email', title: 'Meeting request', body: 'Professor, could we meet next week?'}]});
  }});
  const started = await post('/workspace/start', {text: 'Draft a letter requesting a meeting.'}, 'history-start-draft');
  await host.drain();
  const thread = '/workspace/conversations/' + started.thread;
  const artifact = thread + '/' + started.messageId + '/artifacts/0';
  const original = await host.ok('GET', artifact);
  assert.equal(original.version, 0);
  const editableKey = 'task:' + started.thread;

  const insert = host.sql.prepare('INSERT INTO u_records (owner, kind, id, parent_id, state, created_at, updated_at, deleted_at, data) VALUES (?,?,?,?,?,?,?,?,?)');
  function seed(kind, id, data, {account = owner, parent = '', time = tiedTime, deleted = false} = {}) {
    insert.run(account, kind, id, parent, data.state ?? 'active', time, time, deleted ? time : null, JSON.stringify(data));
  }
  const plan = {title: 'A plan', state: 'active', trial: false};
  const custom = {title: 'A self-created task', state: 'active', standalone: true};

  // Insert newest ties in reverse ID order. One plan and one standalone task share an
  // ID precisely at the first page boundary, as can happen with imported records.
  for (let i = 109; i >= 0; i--) {
    if (i % 2 === 0 || i === 49) seed('guidance_plan', fixtureId(i), plan);
    if (i % 2 === 1) seed('workspace_context', fixtureId(i), custom);
  }
  seed('guidance_plan', 'archived', {...plan, state: 'archived'});
  seed('guidance_plan', 'trial', {...plan, trial: true});
  seed('guidance_plan', 'deleted-plan', plan, {deleted: true});
  seed('workspace_context', 'shared-context', {...custom, standalone: false});
  seed('workspace_context', 'deleted-task', custom, {deleted: true});
  seed('workspace_context', 'foreign-only', {...custom, title: 'Foreign private title'}, {account: other, time: savedTime});
  seed('guidance_plan', fixtureId(98), {...plan, title: 'Foreign plan'}, {account: other});
  seed('student_workspace_artifact', 'foreign-activity', {}, {account: other, parent: fixtureId(98), time: savedTime});
  seed('student_workspace_message', 'deleted-activity', {}, {parent: fixtureId(90), time: savedTime, deleted: true});

  const tiedKeys = [];
  for (let i = 0; i < 110; i++) {
    if (i % 2 === 1) tiedKeys.push('task:' + fixtureId(i));
    if (i % 2 === 0 || i === 49) tiedKeys.push('plan:' + fixtureId(i));
  }
  async function readPages() {
    const first = await host.ok('GET', history);
    assert.equal(first.limited, true);
    assert.ok(first.nextCursor);
    const second = await host.ok('GET', pagePath(first.nextCursor));
    assert.equal(second.limited, true);
    assert.ok(second.nextCursor);
    const last = await host.ok('GET', pagePath(second.nextCursor));
    assert.equal(last.limited, false);
    assert.equal(last.nextCursor, null);
    assert.deepEqual([first, second, last].map(page => page.tasks.length), [50, 50, 12]);
    return [first, second, last];
  }

  const pages = await readPages();
  const allTasks = pages.flatMap(page => page.tasks);
  const expected = [...tiedKeys, editableKey];
  assert.deepEqual(allTasks.map(taskKey), expected, 'every expected plan/task is paged once in its exact position');
  assert.ok(allTasks.slice(0, -1).every(row => row.updatedAt === tiedTime), 'foreign/deleted activity cannot affect recency');
  assert.equal(allTasks.at(-1).updatedAt, originalTime);
  assert.equal(taskKey(pages[0].tasks.at(-1)), 'task:' + fixtureId(49));
  assert.equal(taskKey(pages[1].tasks[0]), 'plan:' + fixtureId(49));
  assert.deepEqual(await readPages(), pages, 'timestamps, task order and cursors are repeatable');
  const foreign = await host.ok('GET', history, undefined, {owner: other});
  assert.deepEqual(foreign.tasks.map(row => [taskKey(row), row.title]), [
    ['plan:' + fixtureId(98), 'Foreign plan'], ['task:foreign-only', 'Foreign private title'],
  ]);
  assert.equal(foreign.nextCursor, null);
  assert.deepEqual((await host.ok('GET', pagePath(pages[0].nextCursor), undefined, {owner: other})).tasks, [],
    'reusing another account’s cursor cannot retrieve its tasks');

  now = Date.parse(savedTime);
  const editedBody = original.body + '\nSigned by the student.';
  await post(artifact + '/revisions', {baseVersion: original.version, originHash: original.originHash,
    title: original.title, body: editedBody}, 'history-save-manual');
  const saved = await host.ok('GET', artifact);
  assert.equal(saved.body, editedBody);
  assert.equal(saved.version, 1);
  const updated = (await readPages()).flatMap(page => page.tasks);
  assert.deepEqual(updated.map(taskKey), [editableKey, ...tiedKeys], 'saving an older result moves only that task to the top');
  assert.equal(updated[0].updatedAt, savedTime);
  assert.equal(modelCalls, 1, 'the manual save and history reads used no extra model turns');

  const badCursors = ['', 'truncated', tiedTime + '|invalid/id|0', tiedTime + '|task|2', '2026-99-99T9Z|task|0',
    '2026-02-30T10:00:00.000Z|task|0'];
  for (const cursor of badCursors) {
    const error = await host.http('GET', pagePath(cursor));
    assert.equal(error.status, 400, 'invalid cursor must be refused: ' + cursor);
    assert.equal(error.body.error.code, 'VALIDATION_FAILED');
  }
  console.log(JSON.stringify({visibleTasks: expected.length, pageSizes: pages.map(page => page.tasks.length),
    manualEditMovedToTop: true, isolatedAccounts: 2, rejectedCursors: badCursors.length, syntheticModelCalls: modelCalls}));
} finally {
  host.cleanup();
}
