import {paymentWebhook} from '../../../lib/server/payment-webhooks';
import { env } from 'cloudflare:workers';
import { dispatch } from '../../../lib/server/service';
import { ApiError,sha } from '../../../lib/server/store';
import type { Database } from '../../../lib/server/store';
import {isLang,translateText,LANG_HEADER,type Lang} from '../../../lib/i18n/core';
import {CATALOG} from '../../../lib/i18n/catalog';
import {getLocaleMessages} from '../../../lib/i18n/locale-messages';
import {handleUnified} from '../../../lib/server/unified';
export const dynamic = 'force-dynamic';
async function handle(request: Request) { const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    const asked=request.headers.get(LANG_HEADER);
    const lang:Lang=isLang(asked)?asked:'zh';
    const messages=await getLocaleMessages(lang).catch(()=>null);
    const say=(message:string)=>translateText(CATALOG,lang,message,0,messages);
    try {
    if(new URL(request.url).pathname==='/api/payments/stripe-test-webhook')return Response.json(await paymentWebhook(request,env as any),{headers:h});
    const owner = request.headers.get('oai-authenticated-user-id');
    if (!owner)
        return Response.json({ error: { code: 'authentication_required', message: say('请先用ChatGPT登录自己的私密小岛。') } }, { status: 401, headers: h });
    // A stale page can outlive an account change. IDs and generation alone are
    // insufficient if both accounts imported the same backup. This is only an
    // expected-owner check; authentication always comes from the trusted header.
    const expectedOwner=request.headers.get('x-island-expected-owner');
    if(expectedOwner!==null&&expectedOwner!==(await sha('island-owner:'+owner)).slice(0,32))
        throw new ApiError(409,'owner_changed','登录账号已经改变；旧页面的输入没有写入新账号，请刷新后核对。');
    const url = new URL(request.url);
    if (!['GET', 'HEAD'].includes(request.method)) {
        const origin = request.headers.get('origin');
        if (origin !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site')
            return Response.json({ error: { code: 'origin_denied', message: say('请从当前小岛页面操作。') } }, { status: 403, headers: h });
    }
    const runtime = env as unknown as {
        DB?: Database;
        OPENAI_API_KEY?: string;
        OPENAI_MODEL?: string;
    };
    if (!runtime.DB)
        throw new ApiError(503, 'storage_unavailable', '小岛存储还没准备好，未保存本次变化。');
    // Unified workspace (2026-11-12): /api/v2 answers {data, error, request_id}; same owner header and origin checks above.
    if (url.pathname.startsWith('/api/v2/'))
        return handleUnified(request, { db: runtime.DB, owner,
            accountEmail: request.headers.get('oai-authenticated-user-email') ?? undefined, env: runtime as any, lang, say });
    let body: unknown = null;
    if (!['GET', 'HEAD'].includes(request.method)) {
        const length = Number(request.headers.get('content-length') || 0);
        if (length > 8 * 1024 * 1024)
            throw new ApiError(413, 'body_limit', '内容超过8MiB限制，未保存。');
        let text = '';
        const reader = request.body?.getReader();
        if (reader) {
            const decoder = new TextDecoder();
            let bytes = 0;
            while (true) {
                const part = await reader.read();
                if (part.done)
                    break;
                bytes += part.value.byteLength;
                if (bytes > 8 * 1024 * 1024) {
                    await reader.cancel();
                    throw new ApiError(413, 'body_limit', '内容超过8MiB限制，未保存。');
                }
                text += decoder.decode(part.value, { stream: true });
            }
            text += decoder.decode();
        }
        try {
            body = JSON.parse(text);
        }
        catch {
            throw new ApiError(400, 'invalid_json', '内容无法读取，请检查后再试。');
        }
    }
    const result = await dispatch({ db: runtime.DB, owner, env: lang==='zh'?runtime:{...runtime,_lang:lang}, lifecycleHeader:request.headers.get('x-island-self-lifecycle') }, request.method, url.pathname.replace(/^\/api/, '') || '/', body, url);
    return Response.json(result, { headers: h });
}
catch (e) {
    if (e instanceof ApiError)
        return Response.json({ error: { code: e.code, message: say(e.message) } }, { status: e.status, headers: h });
    return Response.json({ error: { code: 'storage_error', message: say('本次变化尚未确认保存，输入请保留并重试。') } }, { status: 503, headers: h });
} }
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
// Uploads of original files and the budget settings of the unified workspace (2026-11-12).
export const PUT = handle;

export const DELETE = handle;
