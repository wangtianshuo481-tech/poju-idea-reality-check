import { fail } from './store';
import type {MarketReadiness} from '../market-types';

// TEST-only transport. This module never accepts card details, live keys,
// customer-supplied payment status or arbitrary provider URLs.
export interface MarketPaymentEnv { STRIPE_TEST_SECRET_KEY?: string; STRIPE_TEST_WEBHOOK_SECRET?:string; }
export interface PaymentOrderProof {
    orderId: string;
    orderHash: string;
    amount: number;
    currency: 'jpy';
}
export interface CheckoutInput extends PaymentOrderProof { name: string; returnURL: string; }
export type PaymentFetcher = (input: string, init?: RequestInit) => Promise<Response>;
export interface VerifiedCheckout {
    id: string;
    url: string | null;
    state: 'paid' | 'waiting' | 'expired';
    status: 'open' | 'complete' | 'expired';
    paymentStatus: 'paid' | 'unpaid';
    paymentIntentId: string | null;
    amount: number;
    currency: 'jpy';
    expiresAt: number;
    testOnly: true;
}
export interface VerifiedRefund {
    state: 'refunded' | 'refund_pending' | 'refund_failed' | 'not_refunded';
    refundId: string | null;
    paymentIntentId: string;
    amount: number;
    currency: 'jpy';
    testOnly: true;
}
const API = 'https://api.stripe.com/v1';
const API_VERSION = '2026-10-28.endive';
const MAX_RESPONSE = 256 * 1024;
const record = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const ref = (v: unknown): string | null => typeof v === 'string' ? v : record(v) && typeof v.id === 'string' ? v.id : null;
function proofValid(p: PaymentOrderProof) {
    if (!p || !/^[\w-]{8,100}$/.test(p.orderId) || !/^[a-f0-9]{64}$/.test(p.orderHash) || !Number.isInteger(p.amount) || p.amount <= 0 || p.amount > 1000000 || p.currency !== 'jpy')
        fail(400, 'payment_order', '订单价格、币种或固定指纹不完整，没有发起付款。免费商品不走支付服务。');
}
function key(env: MarketPaymentEnv) {
    if (!env.STRIPE_TEST_SECRET_KEY) fail(503, 'payment_not_configured', 'Stripe测试付款尚未配置；没有扣款或发放付费使用权。');
    if (!/^sk_test_[A-Za-z0-9_]+$/.test(env.STRIPE_TEST_SECRET_KEY) || env.STRIPE_TEST_SECRET_KEY.length < 16)
        fail(503, 'payment_test_only', '付款通道仅接受Stripe测试密钥，禁止真实扣款。请在安全设置中核对测试配置。');
    return env.STRIPE_TEST_SECRET_KEY;
}
export function paymentCapabilities(env: MarketPaymentEnv) {
    const configured = !!env.STRIPE_TEST_SECRET_KEY && /^sk_test_[A-Za-z0-9_]+$/.test(env.STRIPE_TEST_SECRET_KEY) && env.STRIPE_TEST_SECRET_KEY.length >= 16;
    return { configured, mode: 'test_only' as const, livePayments: false, settlement: false,
        requiredVariables: ['STRIPE_TEST_SECRET_KEY'], webhookAvailable: false,
        reconciliation: 'authenticated_server_lookup' as const,
        reason: configured ? '仅Stripe测试环境；返回订单后由服务端核对，不代表商业收款或创作者到账。' : '缺少可用的Stripe测试付款配置；免费领取仍可使用。',
        webhookReason: '原站点保持私密访问；未接通公网Stripe通知入口，不能承诺关页期间即时自动交付。' };
}
// Read-only, configuration-level readiness. A configured test key is never
// evidence of an accepted charge, commercial qualification or payout.
export function marketReadiness(env: MarketPaymentEnv):MarketReadiness {
    const p=paymentCapabilities(env);
    return {status:'blocked',livePayments:false,automaticFulfillment:false,creatorSettlement:false,checks:[
        {id:'test_checkout',status:p.configured?'ready':'missing',label:'Stripe测试付款配置',nextStep:p.configured?'测试配置已登记，仍需在隔离测试中核对本单金额、币种、固定版本及整单退款。':'在安全环境配置现有Stripe测试凭据，再完成测试付款和退款验收；不要将密钥填入商品介绍。'},
        {id:'webhook_code',status:'ready',label:'测试通知的验签与幂等处理代码',nextStep:'已实现原始签名验证、事件处理和当前提供方状态复核；代码可用不代表入口已部署。'},
        {id:'webhook',status:'blocked',label:'关页后的实际通知入口',nextStep:'需独立部署通知转发入口并配置测试验签凭据，保持本站私密访问；完成真实沙箱通知、乱序、退款及关闭页面验收前，仍需返回订单手动核对。'},
        {id:'live_checkout',status:'blocked',label:'正式收款',nextStep:'确认经营主体、支持地区、商业条款、正式商家资格和责任后，再单独实现并验收正式通道；当前代码只接受测试密钥。'},
        {id:'connect',status:'blocked',label:'创作者入驻与结算',nextStep:'确定收费方、费用与退款责任，接入Connect创作者账户和身份验证，核对收款/转账能力及银行账户；当前没有可结算余额或提现。'},
        {id:'payout',status:'blocked',label:'创作者实际到账',nextStep:'接入支付服务权威的转账、payout及失败通知，并完成对账后才显示实际到账；测试成交额不能计为收入。'}
    ]};
}
async function stripe(path: string, env: MarketPaymentEnv, fetcher: PaymentFetcher, method: 'GET' | 'POST' = 'GET', fields?: URLSearchParams, idempotencyKey?: string): Promise<Record<string, any>> {
    const secret = key(env), controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetcher(API + path, { method, redirect: 'manual', signal: controller.signal,
            headers: { Authorization: 'Bearer ' + secret, 'Stripe-Version': API_VERSION, ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
            ...(fields ? { body: fields.toString() } : {}) });
        if (response.status === 401 || response.status === 403) fail(503, 'payment_configuration', '测试付款鉴权未通过，请核对安全配置；不要重复尝试付款。');
        if (response.status === 429) fail(503, 'payment_rate_limited', '测试付款服务限流，订单保留；本批停止，不会自动重复请求。');
        if (!response.ok || response.status < 200 || response.status >= 300)
            fail(response.status >= 500 || response.status >= 300 && response.status < 400 ? 503 : 502, 'payment_provider_unconfirmed', '测试付款服务未确认本次操作。订单保留，请按原订单核对；不能据此认为已付款或已退款。');
        if (Number(response.headers.get('content-length') || 0) > MAX_RESPONSE) fail(502, 'payment_response_size', '测试付款返回超出读取限制，尚未确认。');
        let bytes = 0, raw = ''; const reader = response.body?.getReader(), decoder = new TextDecoder();
        if (reader) { while (true) { const part = await reader.read(); if (part.done) break; bytes += part.value.byteLength; if (bytes > MAX_RESPONSE) { await reader.cancel(); fail(502, 'payment_response_size', '测试付款返回超出读取限制，尚未确认。'); } raw += decoder.decode(part.value, { stream: true }); } raw += decoder.decode(); }
        let body: unknown; try { body = JSON.parse(raw); } catch { fail(502, 'payment_response', '测试付款返回无法核对，尚未发放使用权。'); }
        if (!record(body)) fail(502, 'payment_response', '测试付款返回无法核对，尚未发放使用权。');
        return body;
    } catch (e) {
        if (record(e) && typeof e.code === 'string' && typeof e.status === 'number') throw e;
        fail(503, 'payment_transport_unknown', '付款连接未确认，订单保留；原请求可能已收到，请核对原订单，不要重建付款。');
    } finally { clearTimeout(timer); }
}
function metadataValid(value: any, p: PaymentOrderProof) { return record(value) && value.order_id === p.orderId && value.order_hash === p.orderHash; }
function sessionValid(s: Record<string, any>, p: PaymentOrderProof, sessionId?: string): VerifiedCheckout {
    if (s.object !== 'checkout.session' || s.livemode !== false || typeof s.id !== 'string' || !/^cs_test_[A-Za-z0-9_]+$/.test(s.id) || sessionId && s.id !== sessionId || s.mode !== 'payment' || s.client_reference_id !== p.orderId || !metadataValid(s.metadata, p) || s.amount_total !== p.amount || s.currency !== p.currency)
        fail(502, 'payment_proof', '付款服务返回与订单、价格、币种或测试环境不一致，没有发放使用权。');
    const items = s.line_items;
    if (!record(items) || items.object !== 'list' || items.has_more !== false || !Array.isArray(items.data) || items.data.length !== 1 || items.data[0]?.quantity !== 1 || items.data[0]?.amount_total !== p.amount || items.data[0]?.currency !== p.currency)
        fail(502, 'payment_line_items', '付款明细未与订单完整对应，没有发放使用权。');
    if (!['open', 'complete', 'expired'].includes(s.status) || !['paid', 'unpaid'].includes(s.payment_status) || s.payment_status === 'paid' && s.status !== 'complete' || s.status === 'expired' && s.payment_status !== 'unpaid' || !Number.isInteger(s.expires_at))
        fail(502, 'payment_status', '付款状态不能核对，没有发放使用权。');
    const paymentIntentId = ref(s.payment_intent);
    if (s.payment_status === 'paid' && (!paymentIntentId || !/^pi_[A-Za-z0-9_]+$/.test(paymentIntentId))) fail(502, 'payment_intent', '已付状态缺少对应交易标识，没有发放使用权。');
    let checkoutURL: string | null = null;
    if (typeof s.url === 'string') { let url: URL; try { url = new URL(s.url); } catch { fail(502, 'payment_checkout_url', '付款入口不能核对。'); } if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com' || url.username || url.password) fail(502, 'payment_checkout_url', '付款入口不属于受支持的Stripe测试通道。'); checkoutURL = url.href; }
    if (s.status === 'open' && !checkoutURL) fail(502, 'payment_checkout_url', '测试付款尚未返回可使用入口。');
    return { id: s.id, url: checkoutURL, state: s.payment_status === 'paid' ? 'paid' : s.status === 'expired' ? 'expired' : 'waiting', status: s.status, paymentStatus: s.payment_status, paymentIntentId, amount: p.amount, currency: p.currency, expiresAt: s.expires_at, testOnly: true };
}
export async function createCheckout(input: CheckoutInput, env: MarketPaymentEnv, fetcher: PaymentFetcher = fetch): Promise<VerifiedCheckout> {
    proofValid(input); key(env);
    if (!input.name?.trim() || input.name.length > 180) fail(400, 'payment_product', '商品名称不完整，没有创建付款。');
    let success: URL; try { success = new URL(input.returnURL); } catch { fail(400, 'payment_return_url', '站内返回地址不完整，没有创建付款。'); }
    if (success.protocol !== 'https:' || success.username || success.password) fail(400, 'payment_return_url', '付款仅支持服务端指定的HTTPS返回地址。');
    success.hash = ''; success.searchParams.set('market_order', input.orderId); success.searchParams.set('checkout', 'returned');
    const cancel = new URL(success); cancel.searchParams.set('checkout', 'cancelled');
    const form = new URLSearchParams({ mode: 'payment', 'line_items[0][price_data][currency]': input.currency, 'line_items[0][price_data][unit_amount]': String(input.amount), 'line_items[0][price_data][product_data][name]': input.name,
        'line_items[0][quantity]': '1', 'payment_method_types[0]': 'card', client_reference_id: input.orderId, 'metadata[order_id]': input.orderId, 'metadata[order_hash]': input.orderHash,
        'payment_intent_data[metadata][order_id]': input.orderId, 'payment_intent_data[metadata][order_hash]': input.orderHash, success_url: success.href, cancel_url: cancel.href, 'expand[]': 'line_items' });
    const s = await stripe('/checkout/sessions', env, fetcher, 'POST', form, 'island-test-checkout:' + input.orderId + ':' + input.orderHash);
    return sessionValid(s, input);
}
export async function reconcileCheckout(sessionId: string, proof: PaymentOrderProof, env: MarketPaymentEnv, fetcher: PaymentFetcher = fetch): Promise<VerifiedCheckout> {
    proofValid(proof); if (!/^cs_test_[A-Za-z0-9_]+$/.test(sessionId)) fail(400, 'payment_session', '测试付款标识无效。');
    return sessionValid(await stripe('/checkout/sessions/' + encodeURIComponent(sessionId) + '?expand%5B%5D=line_items', env, fetcher), proof, sessionId);
}
export async function cancelCheckout(sessionId: string, proof: PaymentOrderProof, env: MarketPaymentEnv, fetcher: PaymentFetcher = fetch): Promise<VerifiedCheckout> {
    const current = await reconcileCheckout(sessionId, proof, env, fetcher);
    if (current.state === 'paid' || current.state === 'expired' || current.status !== 'open') return current;
    let failure: unknown;
    try { await stripe('/checkout/sessions/' + encodeURIComponent(sessionId) + '/expire', env, fetcher, 'POST', new URLSearchParams({ 'expand[]': 'line_items' }), 'island-test-expire:' + proof.orderId + ':' + proof.orderHash); }
    catch (e) { failure = e; }
    // Payment may win the cancel race, or expire may succeed while its response
    // is lost. One read-only reconciliation resolves either without a new write.
    const final = await reconcileCheckout(sessionId, proof, env, fetcher);
    if (final.state === 'paid' || final.state === 'expired') return final;
    if (failure) throw failure;
    fail(502, 'payment_cancel_unconfirmed', '付款取消尚未确认，订单保留；没有标记取消或发放使用权。');
}
async function refundContext(sessionId: string, proof: PaymentOrderProof, env: MarketPaymentEnv, fetcher: PaymentFetcher) {
    const session = await reconcileCheckout(sessionId, proof, env, fetcher);
    if (session.state !== 'paid' || !session.paymentIntentId) fail(409, 'refund_not_paid', '只有服务端核对已付款的测试订单可以申请退款。');
    const pi = await stripe('/payment_intents/' + encodeURIComponent(session.paymentIntentId), env, fetcher);
    if (pi.object !== 'payment_intent' || pi.id !== session.paymentIntentId || pi.livemode !== false || pi.status !== 'succeeded' || pi.amount !== proof.amount || pi.amount_received !== proof.amount || pi.currency !== proof.currency || !metadataValid(pi.metadata, proof))
        fail(502, 'refund_payment_proof', '退款对应的测试交易与原订单不一致，没有退款或撤销使用权。');
    return session.paymentIntentId;
}
function refundValue(r: any, proof: PaymentOrderProof, pi: string): VerifiedRefund {
    // Stripe Refund objects have no required livemode field. Their test boundary
    // is established by the verified test Checkout + PaymentIntent + test key.
    if (!record(r) || r.object !== 'refund' || typeof r.id !== 'string' || !/^re_[A-Za-z0-9_]+$/.test(r.id) || r.livemode !== undefined && r.livemode !== false || ref(r.payment_intent) !== pi || r.currency !== proof.currency || r.amount !== proof.amount)
        fail(502, 'refund_proof', '退款金额、币种或交易标识不一致；首版仅支持整单测试退款，没有撤销使用权。');
    if (!['pending', 'requires_action', 'succeeded', 'failed', 'canceled'].includes(r.status)) fail(502, 'refund_status', '退款状态未确认，不能标为退款成功。');
    return { state: r.status === 'succeeded' ? 'refunded' : r.status === 'pending' || r.status === 'requires_action' ? 'refund_pending' : 'refund_failed', refundId: r.id, paymentIntentId: pi, amount: proof.amount, currency: proof.currency, testOnly: true };
}
async function refundLookup(pi: string, proof: PaymentOrderProof, env: MarketPaymentEnv, fetcher: PaymentFetcher): Promise<VerifiedRefund | null> {
    const list = await stripe('/refunds?payment_intent=' + encodeURIComponent(pi) + '&limit=100', env, fetcher);
    if (list.object !== 'list' || !Array.isArray(list.data) || list.has_more !== false) fail(502, 'refund_list', '退款列表未完整核对，没有创建新退款或撤销使用权。');
    if (list.data.length > 1 || list.data.some((r: any) => r.amount !== proof.amount)) fail(409, 'refund_partial_unsupported', '存在部分或多笔退款，当前整单流程不能自动处理；原使用权保留，请核对交易。');
    return list.data.length ? refundValue(list.data[0], proof, pi) : null;
}
export async function reconcileRefund(sessionId: string, proof: PaymentOrderProof, env: MarketPaymentEnv, fetcher: PaymentFetcher = fetch): Promise<VerifiedRefund> {
    const pi = await refundContext(sessionId, proof, env, fetcher);
    return await refundLookup(pi, proof, env, fetcher) ?? { state: 'not_refunded', refundId: null, paymentIntentId: pi, amount: proof.amount, currency: proof.currency, testOnly: true };
}
export async function refundCheckout(sessionId: string, proof: PaymentOrderProof, env: MarketPaymentEnv, fetcher: PaymentFetcher = fetch): Promise<VerifiedRefund> {
    const pi = await refundContext(sessionId, proof, env, fetcher), prior = await refundLookup(pi, proof, env, fetcher);
    if (prior) return prior;
    const form = new URLSearchParams({ payment_intent: pi, amount: String(proof.amount), reason: 'requested_by_customer', 'metadata[order_id]': proof.orderId, 'metadata[order_hash]': proof.orderHash });
    const created = await stripe('/refunds', env, fetcher, 'POST', form, 'island-test-refund:' + proof.orderId + ':' + proof.orderHash);
    if (!metadataValid(created.metadata, proof)) fail(502, 'refund_order', '退款确认未绑定原订单，没有撤销使用权。');
    return refundValue(created, proof, pi);
}
