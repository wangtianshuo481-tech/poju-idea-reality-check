import snapshot from './review-reference-snapshot.json';

const batchId = `owner-review-reference-${snapshot.version}`;
const counts = Object.fromEntries(
  Object.entries(snapshot.counts).map(([kind, active]) => [kind, { active, retired: 0, revisions: active }]),
);
const label = `验收样本 · 日本升学资料 · ${snapshot.version}`;
const skillCount = snapshot.rows.filter(row => row.facets.includes('|skill|')).length;
const report = JSON.stringify({
  parts: { skills: { received: skillCount, added: skillCount, modified: 0, unchanged: 0, restored: 0, problems: [] } },
  retired: {},
  counts,
  partial: true,
  coverage: `${snapshot.counts.jp_school} 所大学 · ${snapshot.labCards} 张研究室卡片 · ${snapshot.directories} 个目录 · ${snapshot.counts.jp_source} 条资料来源`,
});
const rows = JSON.stringify(snapshot.rows);
const hasCatalog = `EXISTS (SELECT 1 FROM ref_items) OR EXISTS (SELECT 1 FROM ref_batches)`;

export async function seedReviewReference(db: D1Database): Promise<void> {
  const result = await db.prepare(`SELECT ${hasCatalog} AS present`).first<{ present: number }>();
  if (result?.present) return;

  const stamp = new Date().toISOString();
  // The claim and rows commit together. The claim also checks for an import that began after the initial read.
  await db.batch([
    db.prepare(`
      INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report)
      SELECT ?,?,?,'owner-review-snapshot','finished',?,?,? WHERE NOT (${hasCatalog})
    `).bind(batchId, label, snapshot.version, stamp, stamp, report),
    db.prepare(`
      INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at)
      SELECT
        json_extract(value,'$.kind'), json_extract(value,'$.id'), json_extract(value,'$.rev'),
        json_extract(value,'$.hash'), 'active', ?, ?, json_extract(value,'$.search'),
        json_extract(value,'$.facets'), json_extract(value,'$.data'),
        json_extract(value,'$.created_at'), json_extract(value,'$.updated_at')
      FROM json_each(?)
      WHERE EXISTS (SELECT 1 FROM ref_batches WHERE id=?)
      ON CONFLICT(kind,id,rev) DO NOTHING
    `).bind(batchId, batchId, rows, batchId),
  ]);
}
