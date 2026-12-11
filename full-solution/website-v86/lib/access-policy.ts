// Owner-only access gate. Runs in the Worker before any page or API handler.
//
// Identity comes only from the trusted `oai-authenticated-user-*` headers that
// the hosting platform (or the local dev sign-in, loopback only) sets. Being
// signed in is not enough: the account must be on ISLAND_ALLOWED_ACCOUNTS.
// With no list configured, production refuses everyone (private by default);
// a dev build allows only the local synthetic account.

export const ALLOWED_ACCOUNTS_VAR = 'ISLAND_ALLOWED_ACCOUNTS';
export const LOCAL_DEV_USER_ID = 'local_seedy';

// Stripe TEST notifications cannot sign in. The handler verifies the raw-body
// signature and answers only an acknowledgement, never project content.
const SIGNATURE_ONLY_PATHS = new Set(['/api/payments/stripe-test-webhook']);
const AUTH_PATHS = new Set(['/signin-with-chatgpt', '/signout-with-chatgpt', '/callback']);

export type AllowList = { ids: Set<string>; emails: Set<string> };

export function parseAllowList(raw: string | undefined | null): AllowList {
  const ids = new Set<string>(), emails = new Set<string>();
  for (const part of String(raw ?? '').split(/[\s,;]+/)) {
    const v = part.trim();
    if (!v) continue;
    if (v.includes('@')) emails.add(v.toLowerCase());
    else ids.add(v);
  }
  return { ids, emails };
}

export type AccessInput = {
  pathname: string;
  method: string;
  search?: string;
  userId: string | null;
  email: string | null;
  allowedAccounts: string | undefined | null;
  dev: boolean;
};

export type AccessDecision =
  | { kind: 'allow' }
  | { kind: 'sign_in'; location: string }
  | { kind: 'unauthenticated' }
  | { kind: 'not_configured' }
  | { kind: 'forbidden' };

export function decideAccess(i: AccessInput): AccessDecision {
  if (SIGNATURE_ONLY_PATHS.has(i.pathname) || AUTH_PATHS.has(i.pathname)) return { kind: 'allow' };
  if (!i.userId || !i.email) {
    const api = i.pathname === '/api' || i.pathname.startsWith('/api/');
    if (!api && (i.method === 'GET' || i.method === 'HEAD')) {
      const back = safeReturn(i.pathname + (i.search ?? ''));
      return { kind: 'sign_in', location: '/signin-with-chatgpt?return_to=' + encodeURIComponent(back) };
    }
    return { kind: 'unauthenticated' };
  }
  const list = parseAllowList(i.allowedAccounts);
  const configured = list.ids.size > 0 || list.emails.size > 0;
  if (!configured) {
    if (i.dev && i.userId === LOCAL_DEV_USER_ID) return { kind: 'allow' };
    return { kind: 'not_configured' };
  }
  if (list.ids.has(i.userId) || list.emails.has(i.email.toLowerCase())) return { kind: 'allow' };
  return { kind: 'forbidden' };
}

function safeReturn(value: string): string {
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  try {
    const u = new URL(value, 'https://app.local');
    if (u.origin !== 'https://app.local' || AUTH_PATHS.has(u.pathname)) return '/';
    return u.pathname + u.search;
  } catch { return '/'; }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  // Not 'no-referrer': that makes browsers send `Origin: null` on same-site
  // POSTs, which the API's Origin check would (correctly) refuse.
  'Referrer-Policy': 'same-origin',
};

/** Response for a refused request; null when the request may continue. */
export function accessResponse(d: AccessDecision, i: AccessInput): Response | null {
  if (d.kind === 'allow') return null;
  if (d.kind === 'sign_in') return new Response(null, { status: 302, headers: { ...PRIVATE_HEADERS, Location: d.location } });
  const api = i.pathname === '/api' || i.pathname.startsWith('/api/');
  const status = d.kind === 'unauthenticated' ? 401 : 403;
  const message = d.kind === 'unauthenticated'
    ? '请先登录。这个小岛只对所有者开放。'
    : d.kind === 'not_configured'
      ? '这个小岛只对所有者开放，但还没有设置允许访问的账号，所以暂时谁都不能进入。'
      : '这个小岛只对所有者开放，当前登录的账号不在允许名单里。';
  const code = d.kind === 'unauthenticated' ? 'authentication_required' : d.kind === 'not_configured' ? 'access_not_configured' : 'account_not_allowed';
  if (api) return Response.json({ error: { code, message } }, { status, headers: { ...PRIVATE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' } });
  const who = i.userId && i.email
    ? `<p>当前登录：${escapeHtml(i.email)}<br>账号 ID：<code>${escapeHtml(i.userId)}</code></p>`
    : '';
  const howTo = d.kind === 'not_configured'
    ? `<p>如果这是你自己的账号：在站点的环境变量 <code>${ALLOWED_ACCOUNTS_VAR}</code> 里填入上面的账号 ID 或邮箱（多个用逗号分隔），重新部署后即可进入。</p>`
    : '';
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>仅所有者可访问</title><style>body{font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem;line-height:1.6;color:#222}code{background:#f2f2f2;padding:0 .25rem;border-radius:3px;word-break:break-all}a{display:inline-block;padding:.6rem 0;min-height:44px}</style></head><body><h1>仅所有者可访问</h1><p>${escapeHtml(message)}</p>${who}${howTo}<p><a href="/signout-with-chatgpt?return_to=/">退出当前账号</a></p></body></html>`;
  return new Response(html, { status, headers: { ...PRIVATE_HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
}

/** Adds the no-index / referrer headers to an allowed response without touching its body. */
export function withPrivateHeaders(res: Response): Response {
  if (res.status === 101) return res;
  const out = new Response(res.body, res);
  out.headers.set('X-Robots-Tag', PRIVATE_HEADERS['X-Robots-Tag']);
  out.headers.set('Cache-Control', PRIVATE_HEADERS['Cache-Control']);
  if (!out.headers.has('Referrer-Policy')) out.headers.set('Referrer-Policy', PRIVATE_HEADERS['Referrer-Policy']);
  return out;
}

/** Private document navigations must not reuse a previous release's HTML through HTTP validators. */
export function freshPageRequest(request:Request):Request{
 const path=new URL(request.url).pathname;
 if(path.startsWith('/api/')||path.startsWith('/_next/')||request.headers.get('rsc')==='1'||!['GET','HEAD'].includes(request.method)||!request.headers.get('accept')?.includes('text/html'))return request;
 const headers=new Headers(request.headers);headers.delete('if-none-match');headers.delete('if-modified-since');headers.set('cache-control','no-cache');return new Request(request,{headers});
}
