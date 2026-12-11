// Outbound URL rules for retrieval (2026-11-12). Only public http(s) pages on default ports; no credentials in the URL;
// no localhost, private, link-local, metadata, CGNAT, multicast or reserved addresses, in any spelling the URL parser
// accepts (decimal, hex and short IPv4 forms are normalized by WHATWG URL first). Every redirect hop is checked again by
// the caller. Paywalls and access limits are not bypassed: a 401/402/403 is recorded as not accessible. Pure: no I/O.

export type UrlVerdict={ok:true;url:URL}|{ok:false;code:'bad_url'|'scheme'|'credentials'|'port'|'host_blocked'|'ip_blocked';detail:string};

const BLOCKED_NAMES=/^(?:localhost|localhost\.localdomain|ip6-localhost|ip6-loopback|metadata|metadata\.google\.internal|instance-data|kubernetes(?:\.default)?)$/i;
const BLOCKED_SUFFIX=/\.(?:localhost|local|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$/i;
/** Public wildcard-DNS services that answer any address, including loopback and private ones (DNS rebinding helpers). */
const REBIND_DOMAINS=/(?:^|\.)(?:nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|vcap\.me|lacolhost\.com|localho\.st|traefik\.me|local\.gd|1u\.ms)$/i;

function v4(host:string):number[]|null{const m=host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);if(!m)return null;const p=m.slice(1).map(Number);return p.every(x=>x<=255)?p:null;}
export function blockedV4([a,b,c]:number[]):boolean{
 return a===0||a===10||a===127||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||
  (a===192&&b===0&&(c===0||c===2))||(a===198&&(b===18||b===19))||(a===198&&b===51&&c===100)||(a===203&&b===0&&c===113)||a>=224;
}
export function blockedV6(host:string):boolean{
 const h=host.replace(/^\[|\]$/g,'').toLowerCase();
 if(h==='::'||h==='::1')return true;
 const mapped=h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);if(mapped){const p=v4(mapped[1]);return !p||blockedV4(p);}
 const hexMapped=h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);if(hexMapped){const x=parseInt(hexMapped[1],16),y=parseInt(hexMapped[2],16);return blockedV4([x>>8,x&255,y>>8,y&255]);}
 const first=parseInt(h.split(':')[0]||'0',16);
 return (first&0xfe00)===0xfc00||(first&0xffc0)===0xfe80||(first&0xff00)===0xff00||h.startsWith('64:ff9b:')||h.startsWith('2001:db8:')||h.startsWith('::');
}
/** True when an already-resolved address must not be contacted. */
export function blockedAddress(addr:string):boolean{const p=v4(addr);return p?blockedV4(p):addr.includes(':')?blockedV6(addr):true;}

/** httpsOnly (used when fetching pages): a hostname that resolves to a service on this machine or a private network
 *  cannot present a valid certificate for that name, so TLS verification fails instead of reaching it. This closes DNS
 *  rebinding in local development, where the runtime itself allows private addresses (miniflare's "internet" network). */
export function checkUrl(raw:string,opts:{httpsOnly?:boolean}={}):UrlVerdict{
 let u:URL;try{u=new URL(raw.trim());}catch{return{ok:false,code:'bad_url',detail:'不是有效的网址。'};}
 if(u.protocol!=='https:'&&u.protocol!=='http:')return{ok:false,code:'scheme',detail:'只允许 http 或 https 网址。'};
 if(opts.httpsOnly&&u.protocol!=='https:')return{ok:false,code:'scheme',detail:'只抓取 https 网页（防止被引到本机或内网的服务）。'};
 if(u.username||u.password)return{ok:false,code:'credentials',detail:'网址里不能带用户名或密码。'};
 if(u.port&&u.port!=='80'&&u.port!=='443')return{ok:false,code:'port',detail:'只允许默认端口。'};
 const host=u.hostname.replace(/\.$/,'');
 if(!host||BLOCKED_NAMES.test(host)||BLOCKED_SUFFIX.test(host)||!host.includes('.')&&!host.includes(':'))return{ok:false,code:'host_blocked',detail:'这个地址指向本机或内网，不能访问。'};
 if(REBIND_DOMAINS.test(host))return{ok:false,code:'host_blocked',detail:'这个域名可以被解析到任意地址（包括本机），不能访问。'};
 const p=v4(host);if(p&&blockedV4(p))return{ok:false,code:'ip_blocked',detail:'这个地址指向本机、内网或保留地址，不能访问。'};
 if(host.startsWith('[')&&blockedV6(host))return{ok:false,code:'ip_blocked',detail:'这个地址指向本机、内网或保留地址，不能访问。'};
 return{ok:true,url:u};
}

/** Visible text of an HTML page: scripts, styles and tags removed, entities for the common cases decoded. */
export function pageText(html:string):string{
 const strip=(t:string)=>t.replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi,' ').replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi,'\n').replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi,' ');
 const decode=(t:string)=>t.replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,'&');
 // Some pages carry HTML inside encoded text (e.g. job descriptions in structured data): decode, then strip again, so
 // excerpts never contain tags (2026-11-12 live rerun showed "</strong></p><ul><li>" in an excerpt).
 return strip(decode(strip(html))).replace(/[ \t\f\v ]+/g,' ').replace(/\s*\n\s*/g,'\n').trim();
}
const norm=(s:string)=>s.normalize('NFKC').replace(/[\s　]+/g,' ').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").trim().toLowerCase();
/** Whether an excerpt occurs in the fetched text (whitespace, width and quote style ignored). Only then may a source be
 *  called checked against its original wording. */
export function excerptFound(text:string,excerpt:string):boolean{const e=norm(excerpt);return e.length>=12&&norm(text).includes(e);}
