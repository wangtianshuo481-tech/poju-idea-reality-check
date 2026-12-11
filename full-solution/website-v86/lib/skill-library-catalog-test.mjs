import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import ts from 'typescript';

const moduleUrl = new URL('./skill-library-catalog.ts', import.meta.url);
const sourceCode = readFileSync(moduleUrl, 'utf8');
const syntax = ts.createSourceFile(moduleUrl.pathname, sourceCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const hash = text => createHash('sha256').update(text, 'utf8').digest('hex');
const blobHash = text => {
    const data = Buffer.from(text, 'utf8');
    return createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + data.length + '\0'), data])).digest('hex');
};

// Import-time and catalog generation must not acquire network or account access.
const savedFetch = globalThis.fetch;
let networkCalls = 0;
globalThis.fetch = async () => { networkCalls++; throw new Error('Catalog network access is forbidden'); };
try {
    for (const node of syntax.statements) {
        if (ts.isImportDeclaration(node)) ok(node.importClause?.isTypeOnly, 'Runtime catalog imports must be type-only');
    }
    const dangerous = [];
    const visit = node => {
        if (ts.isCallExpression(node) && ['fetch', 'eval', 'require', 'Function'].includes(node.expression.getText(syntax))) dangerous.push(node.expression.getText(syntax));
        ts.forEachChild(node, visit);
    };
    visit(syntax);
    eq(dangerous, [], 'No fetch, script evaluator or Node loader in production catalog');
    ok(!/node:fs|node:child_process|process\.env|https:\/\/api\./.test(sourceCode), 'No filesystem, process secret access or API endpoint in runtime catalog');

    const code = ts.transpileModule(sourceCode, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
    const catalogModule = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
    const { skillLibraryCatalog, SKILLS33_UPSTREAM_FILES, SKILLS33_UPSTREAM_COMMIT, SKILLS33_ADAPTATION_NOTICE } = catalogModule;
    const catalog = await skillLibraryCatalog();
    eq(catalog.length, 7, 'Six platform packs and one reviewed external adaptation');
    eq(catalog.reduce((count, row) => count + row.content.methods.length, 0), 16, 'Only sixteen concrete methods');
    eq(new Set(catalog.map(row => row.entry.id)).size, 7, 'Pack identifiers are unique');
    eq([...new Set(catalog.map(row => row.entry.category))].sort(), ['升学', '写作反馈', '思路对照', '求职', '研究设计', '论文阅读'].sort(), 'Six requested categories');
    const allMethodIds = catalog.flatMap(row => row.content.methods.map(method => method.id));
    eq(new Set(allMethodIds).size, 16, 'Method identifiers are unique across packs');

    for (const { entry, content } of catalog) {
        eq(entry.contentHash, hash(JSON.stringify(content)), 'Content hash covers exact serialized CapabilityContent: ' + entry.id);
        eq(entry.methods, content.methods.map(({ id, name, description }) => ({ id, name, description })), 'Discovery methods match executable methods');
        eq(entry.creatorName, content.creatorName, 'Summary retains creator attribution');
        eq(entry.revision, 'v1', 'Reviewed revision is explicit');
        eq(content.priceYen, 0, 'Catalog does not mint a sale or payment');
        eq(content.sharedSourceIds, [], 'No bundle-wide automatic source activation');
        ok(content.name.length <= 80 && content.description.length <= 1000 && content.audience.length <= 500 && content.creatorName.length <= 80, 'Content fits existing field contract');
        ok(content.license.length > 0 && content.license.length <= 1000, 'License summary fits existing limit');
        ok(content.sources.length <= 8 && content.sources.reduce((n, item) => n + item.text.length, 0) <= 24000, 'Source count and total text fit existing limits');
        ok(content.methods.length >= 2 && content.methods.length <= 3, 'A small selectable pack, not an exhaustive enabled catalog');
        const ids = new Set(content.sources.map(item => item.id));
        eq(ids.size, content.sources.length, 'Source identifiers are unique');
        for (const source of content.sources) {
            ok(/^[\w-]{1,50}$/.test(source.id), 'Source ID fits restorable citation contract');
            ok(source.text.length <= 8000, 'Each source fits the 8000-character limit');
            eq(source.hash, hash(source.text), 'Source hash covers exact original text');
            eq(source.readStatus, 'provided_text', 'Catalog contains reviewed text, not unread links');
        }
        for (const method of content.methods) {
            ok(method.steps.length > 0 && method.steps.length <= 8 && method.steps.every(step => step.length > 0 && step.length <= 500), 'Procedural steps fit existing limits');
            ok(method.name.length <= 60 && method.description.length <= 600 && method.appliesTo.length <= 600 && method.inputs.length <= 600 && method.output.length <= 800 && method.limits.length <= 800, 'Method fields fit existing contract');
            ok(method.dependencies.length > 0 && method.dependencies.every(dep => ['conversation', 'selected_text'].includes(dep)), 'Only currently available conversation and selected-text dependencies');
            eq(method.dependencies.includes('selected_text'), method.needsUserMaterial, 'Material-required methods declare selected text');
            ok(method.sourceIds.length > 0 && method.sourceIds.every(id => ids.has(id)), 'Every method references present reviewed text');
            ok(method.inputs && method.output && method.limits, 'Each method has concrete input, output and limits');
        }
    }

    const platform = catalog.filter(row => row.entry.id.startsWith('platform-'));
    eq(platform.length, 6, 'Six explicitly native packs');
    for (const row of platform) {
        eq(row.entry.creatorName, '平台方法模板', 'Native templates never impersonate experts');
        eq(row.entry.sourceUrl, 'https://private-site.example.com', 'No invented external endorsement');
        ok(['私用','修改','商用','再分发','保留平台模板来源','自检','不冒充','独家方法','效果认证'].every(term => row.content.license.includes(term)), 'Native reuse and review boundaries are explicit');
        for (const method of row.content.methods) {
            eq(method.sourceIds, ['native-' + method.id], 'Only the selected native method document is linked');
            const text = row.content.sources.find(item => item.id === method.sourceIds[0]).text;
            ok(text.includes(method.name) && !row.content.methods.some(other => other.id !== method.id && text.includes('# ' + other.name)), 'No unrelated method body in selected method source');
        }
    }

    const manifest = JSON.parse(readFileSync(new URL('../third_party/skills33/anthropic-internal-comms/upstream.json', import.meta.url), 'utf8'));
    eq(manifest.commit, SKILLS33_UPSTREAM_COMMIT, 'Pinned upstream commit matches bundled manifest');
    ok(/^[a-f0-9]{40}$/.test(manifest.commit), 'Pin is a commit, not mutable main');
    eq(SKILLS33_UPSTREAM_FILES.length, 4, 'Only three instruction originals and the complete license');
    for (const file of SKILLS33_UPSTREAM_FILES) {
        const onDisk = readFileSync(new URL('../' + file.localPath, import.meta.url), 'utf8');
        eq(onDisk, file.text, 'Runtime original equals unchanged vendored file');
        eq(hash(file.text), file.sha256, 'Full original SHA256 preserved');
        eq(blobHash(file.text), file.gitBlobSha, 'Exact bytes reproduce upstream Git blob SHA');
        ok(file.url.includes('/' + manifest.commit + '/'), 'Every upstream original uses pinned URL');
    }
    const external = catalog.find(row => row.entry.id === 'anthropic-internal-comms-text');
    eq(external.entry.creatorName, 'Anthropic（文字方法改编）', 'External author survives adaptation');
    eq(external.entry.license, 'Apache-2.0', 'Verified per-directory license is shown');
    const license = SKILLS33_UPSTREAM_FILES.find(file => file.upstreamPath.endsWith('/LICENSE.txt')).text;
    ok(license.length > 8000, 'Full license requires preserved parts');
    const parts = ['anthropic-license-1', 'anthropic-license-2'].map(id => external.content.sources.find(item => item.id === id).text);
    eq(parts.join(''), license, 'License parts reconstruct every original character in order');
    ok(license.includes('Copyright 2026 Anthropic, PBC.') && license.includes('END OF TERMS AND CONDITIONS') && license.includes('limitations under the License.'), 'Complete Apache text and copyright retained');
    const suppliedIds = new Set([...external.content.sharedSourceIds, ...external.content.methods.flatMap(method => method.sourceIds)]);
    eq([...suppliedIds].sort(), ['anthropic-3p', 'anthropic-general'], 'Only reviewed 3P/general text is model-associated');
    ok(![...suppliedIds].some(id => /license|notice|original-skill/.test(id)), 'License, NOTICE and original SKILL never become model sources');
    ok(external.entry.limits.includes('新闻简报') && external.entry.limits.includes('FAQ') && external.entry.limits.includes('不是完整原包安装'), 'Unbundled examples and partial adaptation are disclosed');
    eq(SKILLS33_ADAPTATION_NOTICE, readFileSync(new URL('../third_party/skills33/anthropic-internal-comms/NOTICE.skills33.txt', import.meta.url), 'utf8'), 'Modification and notice review record retained');
    eq(manifest.noticeReview.applicableEntries, [], 'No unrelated binary/font dependencies copied');
    eq(manifest.noticeReview.directoryNoticePresent, false, 'Directory NOTICE audit recorded');

    const stable = await skillLibraryCatalog();
    catalog[0].content.methods[0].steps[0] = 'MUTATED_PERSONAL_COPY';
    catalog[6].content.sources[0].text = 'MUTATED_ORIGINAL';
    const fresh = await skillLibraryCatalog();
    eq(fresh, stable, 'Changing a returned copy cannot mutate reviewed catalog constants');
    eq(networkCalls, 0, 'No network or provider API calls during catalog discovery');
    console.log(JSON.stringify({ passed: true, checks, packs: 7, methods: 16, realProviderCalls: 0, networkCalls, productionWrites: 0, scope: 'reviewed local catalog, exact upstream bytes/license/hash, existing content limits and available dependencies; not model semantics or external platform installation' }));
} finally {
    globalThis.fetch = savedFetch;
}

