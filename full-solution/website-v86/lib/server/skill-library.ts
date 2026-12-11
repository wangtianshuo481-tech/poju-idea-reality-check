import {updateAttribution} from './capability-attribution';
import { z } from 'zod';
import type { CapabilityBinding, CapabilityContent, CapabilityGrant, CapabilityPackage, CapabilityRelease } from '../capability-types';
import { CAPABILITY_DEPENDENCIES } from '../capability-types';
import { skillLibraryPackageId } from '../skill-library-types';
import { skillLibraryCatalog } from '../skill-library-catalog';
import { previewSkillImport } from '../skill-import';
import { creationRequestHash } from '../studio-types';
import { type Database, type Meta, type Put, fail, generation, list, mutate, now, object, ownerMeta, put, replay, required, sha, uuid } from './store';

const id = z.string().min(1).max(100).regex(/^[\w-]+$/);
const version = z.number().int().positive();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const mutation = z.object({ generation: version, operationId: id.min(8) });
const installSchema = mutation.extend({ selfId: id, entryId: id, revision: z.string().min(1).max(200), contentHash: digest, reviewed: z.literal(true), baseBindingVersion: z.number().int().nonnegative() }).strict();
const importSchema = mutation.extend({
    input: z.object({ files: z.array(z.object({ path: z.string().min(1).max(300), text: z.string().max(24000) }).strict()).min(1).max(16), sourceUrl: z.string().max(2000), sourceRevision: z.string().max(200), originalAuthor: z.string().max(80), licenseLabel: z.string().max(200) }).strict(),
    reviewed: z.literal(true), rightsConfirmed: z.literal(true)
}).strict();
interface Context { db: Database; owner: string }
interface Boundary {
    validateContent(value: unknown): Promise<CapabilityContent>;
    importMarketBoundary(c: Context, m: Meta, content: CapabilityContent): Promise<void>;
}
function read<T extends z.ZodTypeAny>(schema: T, input: unknown): z.output<T> {
    const parsed = schema.safeParse(input);
    if (!parsed.success) fail(400, 'skill_input', '请核对所选Skill、来源、许可和确认范围；原输入保留。');
    return parsed.data;
}
// Release restore accepts UUIDs. Its identity is derived from the immutable
// content, while no owner identity or account right is encoded in public files.
const releaseId = (hash: string) => hash.slice(0, 8) + '-' + hash.slice(8, 12) + '-5' + hash.slice(13, 16) + '-a' + hash.slice(17, 20) + '-' + hash.slice(20, 32);

async function checkKinds(c: Context, m: Meta, expected: Array<[string, string]>) {
    for (const [kind, key] of expected) {
        const collision = await c.db.prepare("SELECT id FROM island_objects WHERE owner=? AND generation=? AND id=? AND kind!=? LIMIT 1").bind(m.owner, m.generation, key, kind).first();
        if (collision) fail(409, 'capability_id_collision', '已有记录占用了Skill标识，没有覆盖任何旧记录。');
    }
}

export async function skillLibraryDispatch(c: Context, method: string, path: string, body: unknown, boundary: Boundary) {
    if (method === 'GET' && path === '/capabilities/skill-library') {
        // Catalog metadata only: no owner initialization, writes or provider work.
        return { handled: true as const, result: { entries: (await skillLibraryCatalog()).map(x => x.entry) } };
    }
    if (method !== 'POST' || !['/capabilities/skill-library/install', '/capabilities/skill-import'].includes(path)) return { handled: false as const };
    const install = path.endsWith('/install');
    const input = install ? read(installSchema, body) : read(importSchema, body);
    const m = await ownerMeta(c.db, c.owner);
    generation(m, input.generation);
    const operation = { route: path, method, body };
    const previous = await replay<any>(c.db, m, input.operationId, operation);
    if (previous) return { handled: true as const, result: previous };
    let result: Record<string, unknown>, writes: Put[];
    if ('entryId' in input) {
        await required(c.db, m, 'self', input.selfId);
        const item = (await skillLibraryCatalog()).find(x => x.entry.id === input.entryId);
        if (!item || item.entry.revision !== input.revision || item.entry.contentHash !== input.contentHash) fail(409, 'skill_library_changed', 'Skill来源版本已有变化，请重新查看并确认；没有静默换版或授权。');
        const content = await boundary.validateContent(item.content);
        if (await sha(content) !== input.contentHash || content.priceYen !== 0 || content.methods.some(x => x.dependencies.some(dep => !CAPABILITY_DEPENDENCIES[dep].available))) fail(422, 'skill_library_unavailable', '此Skill版本尚不能沿当前文字方法路径完整使用，未创建授权。');
        await boundary.importMarketBoundary(c, m, content);
        const packId = skillLibraryPackageId(item.entry), fixedReleaseId = releaseId(input.contentHash), grantId = 'skillgrant-' + input.contentHash;
        const bindingId = 'capbind-' + await sha({ selfId: input.selfId, packageId: packId });
        await checkKinds(c, m, [['capability_package', packId], ['capability_grant', grantId], ['capability_binding', bindingId]]);
        const existingPack = await object<CapabilityPackage>(c.db, m, 'capability_package', packId);
        const existingGrant = await object<CapabilityGrant>(c.db, m, 'capability_grant', grantId);
        const existingBinding = await object<CapabilityBinding>(c.db, m, 'capability_binding', bindingId);
        if ((existingBinding?.version ?? 0) !== input.baseBindingVersion) fail(409, 'capability_binding_version', '当前分身的Skill授权已有变化，请重新核对；没有覆盖。');
        if (!existingPack && (await list(c.db, m, 'capability_package', undefined, 25)).length >= 24) fail(409, 'capability_limit', '能力包库已满，请先整理；没有创建部分授权。');
        if (!existingGrant && (await list(c.db, m, 'capability_grant', undefined, 81)).length >= 80) fail(409, 'grant_limit', '拥有记录达到80条上限，没有创建部分授权。');
        if (!existingBinding && (await list(c.db, m, 'capability_binding', undefined, 257)).length >= 256) fail(409, 'binding_limit', '分身授权达到上限，没有创建部分授权。');
        const stamp = now();
        const fixedRelease: CapabilityRelease = { id: fixedReleaseId, number: 1, content, hash: input.contentHash, visibility: 'private', review: 'creator_confirmed_not_platform_certified', createdAt: stamp };
        const pack: CapabilityPackage = existingPack ?? { attribution:await updateAttribution(content,1,input.operationId,'imported_unknown'),id: packId, content, version: 1, releases: [fixedRelease], createdAt: stamp, updatedAt: stamp };
        const release = pack.releases.find(x => x.id === fixedReleaseId);
        if (pack.marketDelivery || !release || release.hash !== input.contentHash || await sha(release.content) !== input.contentHash || release.visibility !== 'private') fail(409, 'skill_library_collision', '已有能力记录与这个固定来源版本不符，没有覆盖。');
        const grant: CapabilityGrant = existingGrant ?? { id: grantId, packageId: pack.id, releaseId: release.id, mode: 'free', version: 1, createdAt: stamp };
        if (grant.packageId !== pack.id || grant.releaseId !== release.id || grant.mode !== 'free' || grant.marketDelivery || grant.expiresAt) fail(409, 'skill_library_collision', '已有拥有记录与这个来源版本不符，没有覆盖。');
        if (existingBinding && (existingBinding.selfId !== input.selfId || existingBinding.packageId !== pack.id || existingBinding.releaseId !== release.id || existingBinding.grantId !== grant.id)) fail(409, 'skill_library_collision', '已有分身授权与这个来源版本不符，没有覆盖。');
        const binding: CapabilityBinding = existingBinding?.enabled ? existingBinding : { id: bindingId, selfId: input.selfId, packageId: pack.id, releaseId: release.id, grantId: grant.id, enabled: true, version: (existingBinding?.version ?? 0) + 1, createdAt: existingBinding?.createdAt ?? stamp, updatedAt: stamp };
        writes = [...existingPack ? [] : [put('capability_package', pack)], ...existingGrant ? [] : [put('capability_grant', grant)], ...existingBinding?.enabled ? [] : [put('capability_binding', binding)]];
        result = { package: pack, release, grant, binding };
    } else {
        let preview: Awaited<ReturnType<typeof previewSkillImport>>;
        try { preview = await previewSkillImport(input.input); }
        catch (error) { fail(422, 'skill_import_invalid', error instanceof Error ? error.message.slice(0, 500) : 'Skill原件无法完整读取，未保存草稿。'); }
        if (preview.blocked || preview.missing.length) fail(422, 'skill_import_blocked', '这份Skill仍缺必要来源、许可、正文或依赖支持，请保留原文并按预览补充；未保存草稿，也未授予工具权限。');
        const content = await boundary.validateContent(preview.content);
        if (await sha(content) !== preview.contentHash) fail(400, 'skill_import_hash', 'Skill转换内容与原文指纹不一致，未保存。');
        await boundary.importMarketBoundary(c, m, content);
        if ((await list(c.db, m, 'capability_package', undefined, 25)).length >= 24) fail(409, 'capability_limit', '能力包库已满；原输入保留。');
        const pack: CapabilityPackage = { attribution:await updateAttribution(content,1,input.operationId,'imported_unknown'),id: uuid(), content, version: 1, releases: [], createdAt: now(), updatedAt: now() };
        result = { package: pack, imported: true };
        writes = [put('capability_package', pack)];
    }
    return { handled: true as const, result: await mutate(c.db, m, input.operationId, operation, { ...result, capabilityReceipt: { operationId: input.operationId, generation: m.generation, requestHash: await creationRequestHash(operation) } }, writes) };
}
