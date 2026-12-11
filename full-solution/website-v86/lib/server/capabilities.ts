import {attributionSchema} from '../capability-attribution';
import {updateAttribution,validateAttribution} from './capability-attribution';
import {marketContent,marketRightValid,marketRequireRight,marketRight,type MarketDelivery} from './market-access';
import {skillLibraryDispatch} from './skill-library';
import { z } from 'zod';
import type { Self, Run } from '../world-types';
import type { CapabilityContent, CapabilityPackage, CapabilityRelease, CapabilityGrant, CapabilityBinding, CapabilityUse, CapabilitySelection, CreatorCard, CapabilityReview, CapabilityMarketOrigin } from '../capability-types';
import { CAPABILITY_DEPENDENCIES,capabilityLegalSource } from '../capability-types';
import { creationRequestHash, eventInProfileContext } from '../studio-types';
import {lifecycleHiddenSources} from './self-lifecycle';
import { type Database, type Meta, ownerMeta, list, object, required, generation, replay, mutate, put, sha, now, uuid, fail } from './store';
const id = z.string().min(1).max(100).regex(/^[\w-]+$/), v = z.number().int().positive(), text = (n: number) => z.string().trim().min(1).max(n), hash = z.string().regex(/^[a-f0-9]{64}$/);
const sourceReferenceId=z.string().min(1).max(145).regex(/^[\w-]+$/);
const marketDeliverySchema=z.object({entitlementId:id,productId:id,offerId:id,contentHash:hash,sourceIdsBySkill:z.record(z.array(sourceReferenceId).max(8)),allowDownload:z.boolean(),allowModify:z.boolean(),allowRedistribute:z.boolean()}).strict();
const mutation = z.object({ generation: v, operationId: id.min(8) }).strict();
export const capabilitySelectionSchema = z.object({ bindingId: id, skillId: id }).strict();
export const capabilityUseSchema = capabilitySelectionSchema.extend({ bindingVersion: v, packageId: id, releaseId: id, releaseHash: hash, label: text(180), sourceIds: z.array(sourceReferenceId).max(8), selection: z.enum(['explicit', 'natural_language']),market:marketDeliverySchema.optional() }).strict();
export const capabilitySourceSchema = z.object({ id:id.max(50), title: text(180), kind: z.enum(['document', 'video', 'audio', 'url', 'case', 'template', 'course', 'quiz']), url: z.string().url().max(2000).refine(s => /^https?:\/\//.test(s)).optional(), text: z.string().max(8000), readStatus: z.enum(['provided_text', 'link_only']), hash }).strict();
export const capabilityMethodSchema = z.object({ id, name: text(60), description: text(600), appliesTo: text(600), inputs: text(600), steps: z.array(text(500)).min(1).max(8), output: text(800), limits: text(800), sourceIds: z.array(id).max(8), dependencies: z.array(z.enum(['conversation', 'selected_text', 'web_search', 'image', 'audio', 'schedule'])).min(1).max(6), needsUserMaterial: z.boolean() }).strict();
export const capabilityContentSchema = z.object({ name: text(80), description: text(1000), audience: text(500), creatorName: text(80), sharedSourceIds: z.array(id).max(8), sources: z.array(capabilitySourceSchema).max(8), methods: z.array(capabilityMethodSchema).min(1).max(12), priceYen: z.number().int().min(0).max(1000000), license: text(1000) }).strict();
// Immutable release fingerprints were recorded over the exact serialized content.
// Validate every field against the strict current contract, but do not reorder a
// valid legacy snapshot on restore. Values that would be trimmed/normalized are
// rejected; preserving property order must never become semantic normalization.
const immutableReleaseContentSchema = z.unknown().transform((raw,ctx) => {
    const checked=capabilityContentSchema.safeParse(raw);
    if(!checked.success){for(const issue of checked.error.issues)ctx.addIssue(issue);return z.NEVER;}
    const canonical=(value:unknown)=>JSON.stringify(value,(_key,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
    if(canonical(raw)!==canonical(checked.data)){ctx.addIssue({code:z.ZodIssueCode.custom,message:'发布版本内容不能在恢复时静默规范化。'});return z.NEVER;}
    return raw as CapabilityContent;
});
const marketOriginSchema=z.object({kind:z.literal('market_offer'),version:z.literal(1),productId:id,offerId:id,contentHash:hash,allowDownload:z.boolean(),allowModify:z.boolean(),allowRedistribute:z.boolean(),siteImportPolicy:z.literal('existing_entitlement_not_author_draft')}).strict();
// Market v2 deliberately fails on older v1-only importers instead of silently
// dropping its provenance. Legacy self-authored v1 exports remain accepted.
const capabilityBundleSchema=z.discriminatedUnion('version',[
    z.object({format:z.literal('possible-selves-capability'),version:z.literal(1),content:immutableReleaseContentSchema,contentHash:hash,marketOrigin:marketOriginSchema.optional()}).passthrough(),
    z.object({format:z.literal('possible-selves-capability'),version:z.literal(2),content:immutableReleaseContentSchema,contentHash:hash,marketOrigin:marketOriginSchema}).passthrough()
]);
const releaseSchema = z.object({ attribution:attributionSchema.optional(), id:z.string().uuid(), number: v, content: immutableReleaseContentSchema, hash, visibility: z.enum(['preview', 'private']), review: z.literal('creator_confirmed_not_platform_certified'), createdAt: z.string().datetime() }).strict();
export const packageRestoreSchema = z.object({ attribution:attributionSchema.optional(), id, marketDelivery:marketDeliverySchema.optional(), content: capabilityContentSchema, version: v, releases: z.array(releaseSchema).max(8), createdAt: z.string().datetime(), updatedAt: z.string().datetime() }).strict();
export const creatorRestoreSchema = z.object({ id: z.literal('creator-card'), name: text(80), bio: text(1500), kind: text(80), version: v, createdAt: z.string().datetime(), updatedAt: z.string().datetime() }).strict();
export const grantRestoreSchema = z.object({ id, packageId: id, releaseId: id, mode: z.enum(['author', 'trial', 'free','market']), marketDelivery:marketDeliverySchema.optional(), expiresAt: z.string().datetime().optional(), version: v, createdAt: z.string().datetime() }).strict();
export const bindingRestoreSchema = z.object({ id, selfId: id, packageId: id, releaseId: id, grantId: id, enabled: z.boolean(), version: v, createdAt: z.string().datetime(), updatedAt: z.string().datetime() }).strict();
const judgment = z.enum(['pass', 'needs_work', 'not_checked']);
export const capabilityReviewInputSchema = z.object({selfId:id,runId:id,runVersion:v,packageId:id,releaseId:id,releaseHash:hash,skillId:id,taskKind:z.enum(['trial','new_task']),judgments:z.object({method:judgment,facts:judgment,feedback:judgment,fit:judgment}).strict(),issues:z.string().trim().max(2000),revisionNotes:z.string().trim().max(2000)}).strict();
export const reviewRestoreSchema = capabilityReviewInputSchema.extend({id:z.string().uuid(),inputHash:hash,outputHash:hash,recordOrigin:z.literal('creator_self_review_not_platform_certified'),executionEvidence:z.literal('committed_model_run'),version:z.literal(1),createdAt:z.string().datetime()}).strict();
const reviewOutput = (r:Run) => r.beats.map(b=>({actorId:b.actorId,line:b.line,sourceIds:b.sourceIds??[]}));
async function reviewRunValid(review:z.output<typeof capabilityReviewInputSchema>,run:any){const u=run?.capability;if(!run||run.status!=='completed'||run.kind!=='talk'||run.selfId!==review.selfId||run.version!==review.runVersion||!run.beats.length||run.index!==run.beats.length||!u||u.packageId!==review.packageId||u.releaseId!==review.releaseId||u.releaseHash!==review.releaseHash||u.skillId!==review.skillId)fail(409,'capability_review_run','请选择本分身已提交完成、方法和版本一致的结果；未保存评审。');}
interface C {
    db: Database;
    owner: string;
}
function read<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> { const p = schema.safeParse(value); if (!p.success)
    fail(400, 'capability_input', '能力包内容不完整，请检查每项方法的输入、做法、输出与限制。原输入保留。'); return p.data; }
async function contentValid(c: CapabilityContent) {
    const sourceIds = new Set(c.sources.map(s => s.id));
    if (sourceIds.size !== c.sources.length || new Set(c.methods.map(s => s.id)).size !== c.methods.length)
        fail(400, 'capability_duplicate', '材料和子能力必须使用独立标识。');
    if (new Set(c.methods.map(s => s.name)).size !== c.methods.length)
        fail(400, 'capability_duplicate', '同一包内的子能力名称应能区分。');
    for (const s of c.sources) {
        if (s.hash !== await sha(s.text) || s.readStatus !== (s.text.trim() ? 'provided_text' : 'link_only') || s.readStatus === 'link_only' && !s.url)
            fail(400, 'capability_source', '材料原文、读取状态或指纹不一致，尚未保存。');
    }
    for (const x of [...c.sharedSourceIds, ...c.methods.flatMap(s => s.sourceIds)])
        if (!sourceIds.has(x))
            fail(400, 'capability_source', '方法引用了不在包内的材料。');
    if (c.sources.reduce((n, s) => n + s.text.length, 0) > 24000)
        fail(413, 'capability_size', '一个包的已确认原文最多24000字；本轮只供给选中方法明确关联的原文。');
}
// Comparison only. Never replace the exact serialization used by historical
// release SHA256, backup validation, order snapshots or payment proof.
const contentValue=(value:unknown)=>JSON.stringify(value,(_key,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
type OfficialOffer={productId:string;sellerOwner:string;offer:any};
function exportOrigin(productId:string,offer:any):CapabilityMarketOrigin{return {kind:'market_offer',version:1,productId,offerId:offer.id,contentHash:offer.hash,allowDownload:offer.listing.terms.allowDownload,allowModify:offer.listing.terms.allowModify,allowRedistribute:offer.listing.terms.allowRedistribute,siteImportPolicy:'existing_entitlement_not_author_draft'};}
async function officialOffer(c:C,productId:string,offerId:string):Promise<OfficialOffer|null>{const row=await c.db.prepare("SELECT data FROM island_market_records WHERE kind='product' AND id=?").bind(productId).first<{data:string}>(),product=row?JSON.parse(row.data):null,offer=product?.offers?.find((x:any)=>x.id===offerId);return offer?{productId,sellerOwner:product.sellerOwner,offer}:null;}
async function importMarketBoundary(c:C,m:Meta,content:CapabilityContent,origin?:CapabilityMarketOrigin){
    const value=contentValue(content);
    const ownPackages=await list<CapabilityPackage>(c.db,m,'capability_package',undefined,24);
    const ownsContent=ownPackages.some(p=>!p.marketDelivery&&(contentValue(p.content)===value||p.releases.some(r=>contentValue(r.content)===value)));
    if(origin){
        const record=await officialOffer(c,origin.productId,origin.offerId);
        if(!record||record.offer.hash!==origin.contentHash||contentValue(record.offer.content)!==value)fail(409,'capability_market_origin','商品来源、不可变版本或完整内容无法核对；未创建原创草稿或使用权。');
        if(contentValue(exportOrigin(record.productId,record.offer))!==contentValue(origin))fail(403,'capability_market_license','商品许可不能由导入文件改写；原订单与使用权保留。');
        if(record.sellerOwner!==c.owner&&!ownsContent)fail(403,'capability_market_license','商品下载副本不能导入为本人原创。本站尚不支持保留商品来源的衍生创作；原外部许可不变，请经已有使用权接入分身。');
        return; // Actual server seller ownership, never a payload author label.
    }
    if(ownsContent)return; // Do not turn a pre-existing author's own bundle into a market purchase.
    const ownRows=await c.db.prepare("SELECT p.id AS productId,json_extract(p.data,'$.sellerOwner') AS sellerOwner,o.value AS offer FROM island_market_records p,json_each(p.data,'$.offers') o WHERE p.kind='product' AND p.owner=? AND json_extract(o.value,'$.content.name')=? AND json_extract(o.value,'$.content.creatorName')=? LIMIT 193").bind(c.owner,content.name,content.creatorName).all<{productId:string;sellerOwner:string;offer:string}>();
    if((ownRows.results??[]).some(r=>r.sellerOwner===c.owner&&contentValue(JSON.parse(r.offer).content)===value))return;
    // Older official exports carried no provenance. Recognize exact offer
    // values regardless of object-key order, with a bounded candidate lookup.
    // A changed/hand-copied work is not detected or claimed to be prevented.
    const rows=await c.db.prepare("SELECT p.id AS productId,json_extract(p.data,'$.sellerOwner') AS sellerOwner,o.value AS offer FROM island_market_records p,json_each(p.data,'$.offers') o WHERE p.kind='product' AND json_extract(o.value,'$.content.name')=? AND json_extract(o.value,'$.content.creatorName')=? LIMIT 65").bind(content.name,content.creatorName).all<{productId:string;sellerOwner:string;offer:string}>();
    const records=rows.results??[];
    if(records.length>64)fail(409,'capability_market_origin','同名商品版本过多，无法安全核对来源；请保留原文件，经原商品使用入口继续。');
    const matches=records.map(r=>({...r,offer:JSON.parse(r.offer)})).filter(r=>contentValue(r.offer.content)===value);
    if(matches.length&&!matches.some(r=>r.sellerOwner===c.owner))fail(403,'capability_market_license','此完整内容对应商品版本，不能丢弃来源再导入为本人原创。请经已有使用权接入；本站尚不支持保留商品来源的衍生创作，原外部许可不变。');
}
async function packageObject(c: C, m: Meta, id: string) { return required<CapabilityPackage>(c.db, m, 'capability_package', id); }
function releaseOf(p: CapabilityPackage, id: string) { const r = p.releases.find(r => r.id === id); if (!r)
    fail(404, 'capability_release', '这个版本不存在，请重新选择。'); return r; }
export async function capabilityLibrary(c: C) { const m = await ownerMeta(c.db, c.owner); return { creator: await object<CreatorCard>(c.db, m, 'creator', 'creator-card'), packages: await Promise.all((await list<CapabilityPackage>(c.db, m, 'capability_package', undefined, 24)).map(async p=>{if(!p.marketDelivery)return p;const right=await marketRight(c.db,p.marketDelivery.entitlementId),active=await marketRightValid(c.db,c.owner,p.marketDelivery,true);return {...p,marketAccess:{active,reason:active?'使用权可用':'使用权未核对、已到期/撤销，或试用次数已用完；原成果保留。',...(right?{requestLimit:right.requestLimit,requestsUsed:right.requestsUsed}:{})}};})), grants: await list<CapabilityGrant>(c.db, m, 'capability_grant', undefined, 80), bindings: await list<CapabilityBinding>(c.db, m, 'capability_binding', undefined, 256), reviews:await list<CapabilityReview>(c.db,m,'capability_review',undefined,256), payment: { available: false, reason: '尚未接通收款与结算，不能付款或标记购买成功；可试用、接入免费包和导出。' }, catalogScope: 'current_private_account' as const }; }
export async function capabilityDispatch(c: C, method: string, path: string, body: unknown, url?:URL) {
    if (!path.startsWith('/capabilities'))
        return { handled: false };
    const skillResult=await skillLibraryDispatch(c,method,path,body,{validateContent:async(value)=>{const content=read(immutableReleaseContentSchema,value);await contentValid(content);return content;},importMarketBoundary});
    if(skillResult.handled)return skillResult;
    const receipt = path.match(/^\/capabilities\/operations\/([\w-]+)$/);
    if (method === 'GET' && receipt) {
        const m = await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();
        if (!m)
            return { handled: true, result: { found: false } };
        const row = await c.db.prepare('SELECT data FROM island_operations WHERE owner=? AND generation=? AND id=?').bind(c.owner, m.generation, receipt[1]).first<{
            data: string;
        }>();
        if (!row)
            return { handled: true, result: { found: false } };
        const value = JSON.parse(row.data);
        if (value._purgedSelf)
            fail(410, 'operation_purged', '该操作的所属分身已彻底删除。');
        const { _operationLifecycle, ...result } = value;
        if (!result.capabilityReceipt)
            fail(404, 'not_found', '不是能力包操作。');
        return { handled: true, result: { found: true, ...result } };
    }
    if (method === 'GET' && path === '/capabilities')
        return { handled: true, result: await capabilityLibrary(c) };
    const exp = path.match(/^\/capabilities\/packages\/([\w-]+)\/export\/([\w-]+)$/);
    if (method === 'GET' && exp) {
        // All exports are pure reads, including legacy callers. The target
        // exporter also binds its read to an explicit generation and identity.
        const m = await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();
        if(!m)fail(404,'not_found','当前账户没有这份方法包。');
        const params=url?.searchParams, scoped=!!params?.size;
        if(scoped){if(params!.size!==1||params!.getAll('generation').length!==1||!/^\d+$/.test(params!.get('generation')??''))fail(400,'capability_export_scope','导出必须指定唯一账户代次。');generation(m,Number(params!.get('generation')));}
        const p = await packageObject(c, m, exp[1]);let r = releaseOf(p, exp[2]),marketOrigin:CapabilityMarketOrigin|undefined;
        if(p.marketDelivery){
            await marketRequireRight(c.db,c.owner,p.marketDelivery);
            const record=await officialOffer(c,p.marketDelivery.productId,p.marketDelivery.offerId);
            if(!record||record.offer.hash!==p.marketDelivery.contentHash)fail(409,'market_delivery_changed','原商品版本无法核对；没有导出内容。');
            marketOrigin=exportOrigin(record.productId,record.offer);
            if(!marketOrigin.allowDownload)fail(403,'market_download','此商品许可不允许下载完整方法；可继续在分身中使用。');
            const content=await marketContent(c.db,c.owner,p.marketDelivery);r={...r,content,hash:p.marketDelivery.contentHash};
            if(scoped){
                const creatorMeta=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(record.sellerOwner).first<Meta>(),original=creatorMeta?await object<CapabilityPackage>(c.db,creatorMeta,'capability_package',record.offer.listing.packageId):null,originalRelease=original?.releases.find(x=>x.id===record.offer.listing.releaseId);
                if(originalRelease?.content.sources.some(s=>capabilityLegalSource(s.title)&&!content.sources.some(x=>x.id===s.id&&x.title===s.title&&x.hash===s.hash&&x.text===s.text&&x.readStatus===s.readStatus)))fail(409,'market_legal_originals','此历史商品固定版本缺少原包的许可或来源原件。请作者补齐后发布新版；未改写旧商品、使用权或成果。');
                await marketRequireRight(c.db,c.owner,p.marketDelivery);
            }
        }
        return { handled: true, result: { format: 'possible-selves-capability', version: marketOrigin?2:1, content: r.content, contentHash: r.hash, license: r.content.license,...scoped?{scope:{ownerKey:(await sha('island-owner:'+c.owner)).slice(0,32),generation:m.generation,packageId:p.id,releaseId:r.id,releaseNumber:r.number}}:{},...marketOrigin?{marketOrigin}:{}, compatibility: { tested: [marketOrigin?'商品原版本与许可核对；站内衍生导入不支持':'本网站导入校验'], notTested: ['Codex', 'WorkBuddy', '其他平台'], toolsPortable: false, includesOtherUserData: false, includesConfirmedPackageCopies:true }, exportedAt: now() } };
    }
    const m = await ownerMeta(c.db, c.owner), base = read(mutation.passthrough(), body);
    generation(m, base.generation);
    const binding = { route: path, method, body };
    const old = await replay<any>(c.db, m, base.operationId, binding);
    if (old)
        return { handled: true, result: old };
    let result: any, puts: any[] = [];
    if(method==='POST'&&path==='/capabilities/reviews'){
        const p=read(mutation.merge(capabilityReviewInputSchema).strict(),body);
        await required<Self>(c.db,m,'self',p.selfId);
        const run=await required<Run>(c.db,m,'run',p.runId);await reviewRunValid(p,run);
        const pack=await packageObject(c,m,p.packageId),release=releaseOf(pack,p.releaseId);
        if(release.hash!==p.releaseHash||!release.content.methods.some(x=>x.id===p.skillId))fail(409,'capability_review_release','原能力版本或子能力不一致，未保存评审。');
        const hidden=await lifecycleHiddenSources(c,m,{ignoreCapabilityBindings:true}),workspace=(await list<any>(c.db,m,'workspace',p.selfId,1))[0];
        if(hidden.has(run.id)||!eventInProfileContext(run,workspace))fail(409,'capability_review_hidden','原结果属于已撤回、删除或旧资料范围，不能新增评审；没有重新授权或供给。');
        for(const id of (run as any)._selectedMaterialIds??[]){const source=await object<any>(c.db,m,'material',id);if(!source?.attached||source.selfId!==p.selfId||source.version!==(run as any)._materials?.[id])fail(409,'capability_review_hidden','原任务材料已解除、改版或不在当前范围，不能把现版本冒充旧结果依据。');}
        for(const id of Object.keys((run as any)._memories??{})){const source=await object<any>(c.db,m,'memory',id);if(!source?.active||source.selfId!==p.selfId||source.version!==(run as any)._memories[id])fail(409,'capability_review_hidden','原任务理解已撤回或改版，不能新增评审。');}
        const previous=await list<CapabilityReview>(c.db,m,'capability_review',undefined,257);
        if(previous.length>=256)fail(409,'capability_review_limit','最多保存256条复查记录，请先导出保留。');
        if(p.taskKind==='new_task'&&!previous.some(x=>x.packageId===p.packageId&&x.releaseId===p.releaseId&&x.releaseHash===p.releaseHash&&x.skillId===p.skillId&&x.taskKind==='trial'&&x.runId!==p.runId&&x.inputHash!==''))fail(409,'capability_review_baseline','先为本版这项子能力保存一条试用评审，再选择原句不同的新任务结果复查。');
        const {generation:_generation,operationId:_operationId,...fields}=p;
        const review:CapabilityReview={...fields,id:uuid(),inputHash:await sha(run.input),outputHash:await sha(reviewOutput(run)),recordOrigin:'creator_self_review_not_platform_certified',executionEvidence:'committed_model_run',version:1,createdAt:now()};
        if(review.taskKind==='new_task'&&!previous.some(x=>x.packageId===review.packageId&&x.releaseId===review.releaseId&&x.releaseHash===review.releaseHash&&x.skillId===review.skillId&&x.taskKind==='trial'&&x.runId!==review.runId&&x.inputHash!==review.inputHash))fail(409,'capability_review_new_input','新任务的完整原句必须与已评审试用任务不同；同一句重试不算新任务。');
        // A holdout must be unseen: a question already used for this sub-method in any version (trial, correction or earlier recheck) does not count.
        if(review.taskKind==='new_task'&&previous.some(x=>x.packageId===review.packageId&&x.skillId===review.skillId&&x.runId!==review.runId&&x.inputHash===review.inputHash))fail(409,'capability_review_reused_input','这道题已在这项子方法的试用、纠错或之前的复查中用过，不能当作没见过的新题；请换一道新题。');
        result={review};puts=[put('capability_review',review)];
    }
    else if (method === 'POST' && path === '/capabilities/creator') {
        const p = read(mutation.extend({ baseVersion: z.number().int().nonnegative(), name: text(80), bio: text(1500), kind: text(80) }).strict(), body), current = await object<CreatorCard>(c.db, m, 'creator', 'creator-card');
        if ((current?.version ?? 0) !== p.baseVersion)
            fail(409, 'creator_version', '创作者介绍已有新版本，原输入保留。');
        if(!current&&await c.db.prepare("SELECT id FROM island_objects WHERE owner=? AND generation=? AND id='creator-card' AND kind!='creator' LIMIT 1").bind(m.owner,m.generation).first())fail(409,'capability_id_collision','旧记录占用了创作者介绍的保留标识，没有改写旧记录。');
        const creator: CreatorCard = { id: 'creator-card', name: p.name, bio: p.bio, kind: p.kind, version: (current?.version ?? 0) + 1, createdAt: current?.createdAt ?? now(), updatedAt: now() };
        result = { creator };
        puts = [put('creator', creator)];
    }
    else if (method === 'POST' && (path === '/capabilities/packages' || path === '/capabilities/import')) {
        const imported = path.endsWith('/import'), p = imported ? read(mutation.extend({ bundle: capabilityBundleSchema }).strict(), body) : read(mutation.extend({ content: capabilityContentSchema }).strict(), body);
        const content: CapabilityContent = 'bundle' in p ? p.bundle.content : p.content;
        await contentValid(content);
        if ('bundle' in p && await sha(content) !== p.bundle.contentHash)
            fail(400, 'capability_hash', '导出包指纹不匹配，未导入。');
        if('bundle' in p)await importMarketBoundary(c,m,content,p.bundle.marketOrigin);
        if ((await list(c.db, m, 'capability_package', undefined, 25)).length >= 24)
            fail(409, 'capability_limit', '当前最多保存24个能力包。');
        const pack: CapabilityPackage = { attribution:await updateAttribution(content,1,p.operationId,imported?'imported_unknown':'author_input'),id: uuid(), content, version: 1, releases: [], createdAt: now(), updatedAt: now() };
        result = { package: pack, imported };
        puts = [put('capability_package', pack)];
    }
    else {
        const route = path.match(/^\/capabilities\/packages\/([\w-]+)(?:\/(release|acquire))?$/), broute = path.match(/^\/capabilities\/bindings(?:\/([\w-]+))?$/);
        if (route) {
            const pack = await packageObject(c, m, route[1]);if(pack.marketDelivery)fail(403,'market_delivery_readonly','接入商品是固定版本，只能经销售使用权管理；不能改价、自授作者或重发受限内容。');
            if (method === 'PATCH' && !route[2]) {
                const p = read(mutation.extend({ baseVersion: v, content: capabilityContentSchema }).strict(), body);
                if (pack.version !== p.baseVersion)
                    fail(409, 'capability_version', '能力包有新修改，未覆盖。请先核对。');
                await contentValid(p.content);
                const next = { ...pack,attribution:await updateAttribution(p.content,pack.version+1,p.operationId,'author_input',pack), content: p.content, version: pack.version + 1, updatedAt: now() };
                result = { package: next };
                puts = [put('capability_package', next)];
            }
            else if (method === 'POST' && route[2] === 'release') {
                const p = read(mutation.extend({ baseVersion: v, visibility: z.enum(['preview', 'private']), reviewed: z.literal(true) }).strict(), body);
                if (pack.version !== p.baseVersion)
                    fail(409, 'capability_version', '草稿已变化，未发布旧版本。');
                if (pack.releases.length >= 8)
                    fail(409, 'release_limit', '此包最多8个不可变版本，请导出保留后新建包。');
                const release: CapabilityRelease = { ...(pack.attribution?{attribution:structuredClone(pack.attribution)}:{}),id: uuid(), number: pack.releases.length + 1, content: pack.content, hash: await sha(pack.content), visibility: p.visibility, review: 'creator_confirmed_not_platform_certified', createdAt: now() };
                const next = { ...pack, version: pack.version + 1, releases: [...pack.releases, release], updatedAt: now() };
                // Author self-review counts for exactly this content (by hash): a published copy of a tested preview keeps its evidence. Not certification.
                const sameContent = p.visibility === 'private' ? (await list<CapabilityReview>(c.db, m, 'capability_review', undefined, 257)).filter(r => r.packageId === pack.id && r.releaseHash === release.hash) : [];
                result = { package: next, release, ...(p.visibility === 'private' ? { testEvidence: { basis: 'creator_self_review_by_content_hash_not_platform_certified', methods: release.content.methods.map(x => ({ skillId: x.id, name: x.name, trial: sameContent.filter(r => r.skillId === x.id && r.taskKind === 'trial').length, newTask: sameContent.filter(r => r.skillId === x.id && r.taskKind === 'new_task').length })) } } : {}) };
                puts = [put('capability_package', next)];
            }
            else if (method === 'POST' && route[2] === 'acquire') {
                const p = read(mutation.extend({ releaseId: id, mode: z.enum(['author', 'trial', 'free']) }).strict(), body), r = releaseOf(pack, p.releaseId);
                if (p.mode !== 'author' && r.visibility !== 'private')
                    fail(403, 'capability_private', '这个试制版只供作者自己核对。');
                if (p.mode === 'free' && r.content.priceYen > 0)
                    fail(503, 'payment_unavailable', '收款尚未接通，没有扣款，也不能登记已购买；可明确选择24小时试用。');
                const grants = await list<CapabilityGrant>(c.db, m, 'capability_grant', undefined, 81);
                const existing = grants.find(g => g.releaseId === r.id && g.mode === p.mode && (!g.expiresAt || g.expiresAt > now()));
                if (existing)
                    result = { grant: existing };
                else {
                    if (grants.length >= 80)
                        fail(409, 'grant_limit', '已拥有记录达到80条上限。');
                    const grant: CapabilityGrant = { id: uuid(), packageId: pack.id, releaseId: r.id, mode: p.mode, ...(p.mode === 'trial' ? { expiresAt: new Date(Date.now() + 86400000).toISOString() } : {}), version: 1, createdAt: now() };
                    result = { grant };
                    puts = [put('capability_grant', grant)];
                }
            }
            else
                fail(404, 'not_found', '没有这个能力包操作。');
        }
        else if (broute) {
            const p = read(mutation.extend({ selfId: id, packageId: id, releaseId: id, grantId: id, baseVersion: z.number().int().nonnegative(), enabled: z.boolean() }).strict(), body);
            await required<Self>(c.db, m, 'self', p.selfId);
            const pack = await packageObject(c, m, p.packageId), r = releaseOf(pack, p.releaseId), grant = await required<CapabilityGrant>(c.db, m, 'capability_grant', p.grantId);
            if(pack.marketDelivery&&p.enabled)await marketRequireRight(c.db,c.owner,pack.marketDelivery,true);
            if (grant.packageId !== pack.id || grant.releaseId !== r.id)
                fail(403, 'capability_grant', '拥有记录与能力包版本不对应。');
            if (p.enabled && grant.expiresAt && grant.expiresAt <= now())
                fail(403, 'trial_expired', '试用已结束，没有自动购买。');
            const key = 'capbind-'+await sha({selfId:p.selfId,packageId:pack.id});
            if (broute[1] && broute[1] !== key)
                fail(403, 'capability_scope', '这条授权不属于所选分身。');
            if(await c.db.prepare("SELECT id FROM island_objects WHERE owner=? AND generation=? AND id=? AND kind!='capability_binding' LIMIT 1").bind(m.owner,m.generation,key).first())fail(409,'capability_id_collision','旧记录占用了授权标识，没有改写旧记录。');
            const prior = await object<CapabilityBinding>(c.db, m, 'capability_binding', key);
            if ((prior?.version ?? 0) !== p.baseVersion)
                fail(409, 'capability_binding_version', '分身授权已变化，请核对后再操作。');
            if (!prior && (await list(c.db, m, 'capability_binding', undefined, 257)).length >= 256)
                fail(409, 'binding_limit', '分身授权数量达到上限。');
            const value: CapabilityBinding = { id: key, selfId: p.selfId, packageId: pack.id, releaseId: r.id, grantId: grant.id, enabled: p.enabled, version: (prior?.version ?? 0) + 1, createdAt: prior?.createdAt ?? now(), updatedAt: now() };
            result = { binding: value };
            puts = [put('capability_binding', value)];
            const runs = await list<any>(c.db, m, 'run', p.selfId, 4000);
            for (const run of runs)
                if (run.capability?.bindingId === key && ['planning', 'ready', 'running'].includes(run.status))
                    puts.push(put('run', { ...run, status: 'cancelled', version: run.version + 1, updatedAt: now() }));
        }
        else
            fail(404, 'not_found', '没有这个能力库操作。');
    }
    return { handled: true, result: await mutate(c.db, m, base.operationId, binding, { ...result, capabilityReceipt: { operationId: base.operationId, generation: m.generation, requestHash: await creationRequestHash(binding) } }, puts) };
}
/** Terms that still apply to outputs after a method can no longer be used: those of the grant actually obtained. Unknown is treated narrowly. */
export async function grantOutputTerms(c: C, m: Meta, grantId: string | undefined):Promise<{allowModify:boolean;allowDownload:boolean;basis:string}>{const grant=grantId?await object<CapabilityGrant>(c.db,m,'capability_grant',grantId):null,pack=grant?await object<CapabilityPackage>(c.db,m,'capability_package',grant.packageId):null,delivery=grant?.marketDelivery??pack?.marketDelivery;if(delivery)return{allowModify:delivery.allowModify,allowDownload:delivery.allowDownload,basis:'按你获得该方法时的条款'};if(grant?.mode==='trial')return{allowModify:false,allowDownload:false,basis:'试用已结束：只保留你亲手写的文字'};return grant&&pack?{allowModify:true,allowDownload:true,basis:'本账户自己的方法库'}:{allowModify:false,allowDownload:false,basis:'方法来源无法核对，按不允许处理'};}
/** Same for a studio run's method: the binding names the grant it was used under. */
export async function capabilityOutputTerms(c: C, m: Meta, use: CapabilityUse){const b=await object<CapabilityBinding>(c.db,m,'capability_binding',use.bindingId);return grantOutputTerms(c,m,b&&b.releaseId===use.releaseId?b.grantId:undefined);}
export async function capabilityBindingValid(c: C, m: Meta, use: CapabilityUse) { const b = await object<CapabilityBinding>(c.db, m, 'capability_binding', use.bindingId); if (!b?.enabled || b.version !== use.bindingVersion || b.releaseId !== use.releaseId)
    return false; const g = await object<CapabilityGrant>(c.db, m, 'capability_grant', b.grantId); if (!g || g.releaseId !== b.releaseId || g.packageId !== b.packageId || g.expiresAt && g.expiresAt <= now())
    return false; const p = await object<CapabilityPackage>(c.db, m, 'capability_package', b.packageId), r = p?.releases.find(r => r.id === b.releaseId); if(p?.marketDelivery&&!await marketRightValid(c.db,c.owner,p.marketDelivery))return false;return Boolean(r && r.hash === use.releaseHash && r.content.methods.some(s => s.id === use.skillId)); }
/** A sentence that asks to use a method by name: 用/按/依照 in Chinese (as before), and the same ask in English or
 *  Japanese (2026-11-11). The method and its package or creator must still be named in the sentence. */
const USES_NAMED_METHOD=/[用按依照]|\b(?:use|using|apply|applying|follow|following|according to)\b|使って|使い|使う|従って|沿って|基づ/i;
export async function resolveCapability(c: C, m: Meta, selfId: string, input: string, selection?: CapabilitySelection, policy: 'auto' | 'none' = 'auto') {
    if (!selection && policy === 'none')
        return null;
    const bindings = (await list<CapabilityBinding>(c.db, m, 'capability_binding', selfId, 24)).filter(b => b.enabled);
    const matches: {
        binding: CapabilityBinding;
        release: CapabilityRelease;
        method: CapabilityContent['methods'][number];delivery?:MarketDelivery;
    }[] = [];
    for (const b of bindings) {
        if (selection && b.id !== selection.bindingId)
            continue;
        const pack = await packageObject(c, m, b.packageId);let r = releaseOf(pack, b.releaseId);if(pack.marketDelivery){await marketRequireRight(c.db,c.owner,pack.marketDelivery,true);r={...r,content:await marketContent(c.db,c.owner,pack.marketDelivery)};}
        const g = await object<CapabilityGrant>(c.db, m, 'capability_grant', b.grantId);
        if (!g || g.expiresAt && g.expiresAt <= now())
            continue;
        for (const s of r.content.methods)
            if (selection ? s.id === selection.skillId : USES_NAMED_METHOD.test(input) && input.includes(s.name) && (input.includes(r.content.name) || input.includes(r.content.creatorName)))
                matches.push({ binding: b, release: r, method: s,delivery:pack.marketDelivery });
    }
    if (matches.length > 1)
        fail(409, 'capability_ambiguous', '有多个方法符合这句话，请在输入框旁选定一项；尚未调用AI。');
    if (!matches.length) {
        if (!selection && USES_NAMED_METHOD.test(input)) {
            const named = (await list<CapabilityPackage>(c.db, m, 'capability_package', undefined, 24)).filter(p => p.releases.some(r => input.includes(r.content.creatorName) || input.includes(r.content.name)));
            if (named.length)
                fail(422, 'capability_choose_skill', '已提到创作者方法，但未能唯一匹配已授权的子能力。请在“＋ → 使用能力”选定一项；尚未调用AI。');
        }
        if (selection)
            fail(403, 'capability_not_authorized', '这个能力未授权给当前分身、已停用或试用到期；原输入保留。');
        return null;
    }
    const chosen = matches[0];
    if (selection) {
        const others = bindings.filter(b => b.id !== selection.bindingId);
        for (const b of others) {
            const p = await packageObject(c, m, b.packageId), r = releaseOf(p, b.releaseId);
            if ((input.includes(r.content.name) || input.includes(r.content.creatorName)) && r.content.methods.some(s => input.includes(s.name)))
                fail(409, 'capability_conflict', '输入中提到另一种方法，与标签选择不同。请明确选哪一个，不会静默替换。');
        }
    }
    const unavailable = chosen.method.dependencies.filter(d => !CAPABILITY_DEPENDENCIES[d].available);
    if (unavailable.length)
        fail(422, 'capability_dependency', '此方法需要尚未接通的能力：' + unavailable.map(d => CAPABILITY_DEPENDENCIES[d].label).join('、') + '。尚未调用AI。');
    const selectedSources = new Set([...chosen.release.content.sharedSourceIds, ...chosen.method.sourceIds]), sources = chosen.release.content.sources.filter(s => selectedSources.has(s.id));
    const unread = sources.filter(s => s.readStatus === 'link_only');
    const use: CapabilityUse = { ...(chosen.delivery?{market:chosen.delivery}:{}),bindingId: chosen.binding.id, bindingVersion: chosen.binding.version, packageId: chosen.binding.packageId, releaseId: chosen.release.id, releaseHash: chosen.release.hash, skillId: chosen.method.id, label: chosen.release.content.creatorName + ' · ' + chosen.method.name, sourceIds: sources.filter(s => s.readStatus === 'provided_text').map(s => 'cap-' + chosen.release.id + '-' + s.id), selection: selection ? 'explicit' : 'natural_language' };
    return { use, method: chosen.method, packageName: chosen.release.content.name, creatorName: chosen.release.content.creatorName, sources: sources.filter(s => s.readStatus === 'provided_text'), unread: unread.map(s => ({ title: s.title, url: s.url, status: '未读取正文' })) };
}
export async function validateCapabilityBackup(d: {
    capabilityPackages: CapabilityPackage[];
    creators: CreatorCard[];
    capabilityGrants: CapabilityGrant[];
    capabilityBindings: CapabilityBinding[];
    selves: Self[];
    runs: any[];
    capabilityReviews?: CapabilityReview[];
}) {
    for (const p of d.capabilityPackages) {
        await contentValid(p.content);
        if(p.attribution)await validateAttribution(p.content,p.attribution,p.version);
        if (new Set(p.releases.map(r => r.id)).size !== p.releases.length)
            fail(400, 'capability_backup', '能力包版本标识重复。');
        for (const r of p.releases) {
            await contentValid(r.content);
            if(r.attribution)await validateAttribution(r.content,r.attribution,p.version);
            if (await sha(r.content) !== r.hash)
                fail(400, 'capability_backup', '能力包发布版本指纹错误。');
        }
    }
    for (const g of d.capabilityGrants) {
        const p = d.capabilityPackages.find(p => p.id === g.packageId), r = p?.releases.find(r => r.id === g.releaseId);
        if(p?.marketDelivery&&(g.mode!=='market'||JSON.stringify(g.marketDelivery)!==JSON.stringify(p.marketDelivery)))fail(400,'market_backup','商品交付的使用权关联不完整。');if(g.mode==='market'&&!p?.marketDelivery)fail(400,'market_backup','市场使用权缺少交付指针。');
        if (!r || g.mode === 'free' && r.content.priceYen > 0 || g.mode === 'trial' && (!g.expiresAt || Date.parse(g.expiresAt) > Date.parse(g.createdAt) + 86400000))
            fail(400, 'capability_backup', '拥有记录不能伪造购买、延长试用或引用缺失版本。');
    }
    for (const b of d.capabilityBindings) {
        const g = d.capabilityGrants.find(g => g.id === b.grantId);
        if (b.id !== 'capbind-'+await sha({selfId:b.selfId,packageId:b.packageId}) || !d.selves.some(s => s.id === b.selfId) || !g || g.packageId !== b.packageId || g.releaseId !== b.releaseId)
            fail(400, 'capability_backup', '分身与能力授权关系不完整。');
    }
    for (const r of d.runs)
        if (r.capability) {
            const u = r.capability, b = d.capabilityBindings.find(b => b.id === u.bindingId), p = d.capabilityPackages.find(p => p.id === u.packageId), release = p?.releases.find(x => x.id === u.releaseId);
            const method = release?.content.methods.find(s => s.id === u.skillId), provided = p?.marketDelivery?.sourceIdsBySkill[u.skillId] ?? release?.content.sources.filter(s => s.readStatus === 'provided_text' && new Set([...(release.content.sharedSourceIds ?? []), ...(method?.sourceIds ?? [])]).has(s.id)).map(s => 'cap-' + release.id + '-' + s.id) ?? [];
            if (r.kind !== 'talk' || u.label !== release?.content.creatorName + ' · ' + method?.name || b?.packageId !== u.packageId || JSON.stringify(provided) !== JSON.stringify(u.sourceIds) || !b || b.selfId !== r.selfId || u.bindingVersion > b.version || !release || release.hash !== u.releaseHash || !release.content.methods.some(s => s.id === u.skillId))
                fail(400, 'capability_backup', '对话的能力使用记录与来源不一致。');
        }
    for(const review of d.capabilityReviews??[]){
        const run=d.runs.find(r=>r.id===review.runId),p=d.capabilityPackages.find(p=>p.id===review.packageId),release=p?.releases.find(r=>r.id===review.releaseId);
        try{await reviewRunValid(review,run);}catch{fail(400,'capability_review_backup','复查记录缺少同分身、同方法及同版本的已提交结果。');}
        if(!d.selves.some(s=>s.id===review.selfId)||release?.hash!==review.releaseHash||!release.content.methods.some(m=>m.id===review.skillId)||review.inputHash!==await sha(run.input)||review.outputHash!==await sha(reviewOutput(run)))fail(400,'capability_review_backup','复查原任务、结果或能力版本指纹不一致。');
        if(review.taskKind==='new_task'&&!(d.capabilityReviews??[]).some(x=>x.packageId===review.packageId&&x.releaseId===review.releaseId&&x.releaseHash===review.releaseHash&&x.skillId===review.skillId&&x.taskKind==='trial'&&x.runId!==review.runId&&x.inputHash!==review.inputHash&&x.createdAt<=review.createdAt))fail(400,'capability_review_backup','新任务复查缺少同版子能力、不同原句的先前试用评审。');
    }
}

