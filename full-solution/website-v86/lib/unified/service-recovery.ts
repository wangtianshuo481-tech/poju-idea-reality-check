import type {ServiceIssueReason} from './operations';
export type ServiceReason = ServiceIssueReason;
export type ServiceHealth = {
 configured: boolean;
 priced: boolean;
 budgeted: boolean;
 access?: {allowed?: boolean; reason?: string | null; counts?: {unknown?: number} | null} | null;
};
export const serviceReasonLabels: Record<ServiceReason,string> = {
 service_unavailable: 'AI 服务暂不可用',
 usage_unconfirmed: '用量待核对',
 access_blocked: '当前账户无法发起 AI 调用',
};
const unknownUsageText = '上次请求的用量尚未确认，请先查看用量记录。';
export function serviceRecoveryReason(health: ServiceHealth | null | undefined, usageUnconfirmed=false, serviceUnavailable=false): ServiceReason | null {
 if (usageUnconfirmed || (health?.access?.counts?.unknown ?? 0)>0 || health?.access?.reason===unknownUsageText) return 'usage_unconfirmed';
 if (serviceUnavailable || !health?.configured) return 'service_unavailable';
 if (health.access?.allowed===false) return 'access_blocked';
 if (!health.priced || !health.budgeted) return 'service_unavailable';
 return null;
}
export function serviceRecoveryMessage(reason: ServiceReason, health?: ServiceHealth | null): string {
 if (reason==='usage_unconfirmed') return unknownUsageText;
 if (reason==='access_blocked' && health?.access?.reason) return health.access.reason;
 if (reason==='service_unavailable' && health?.configured===false) return '平台尚未启用 AI 服务，请联系站点管理员。';
 if (reason==='service_unavailable' && health?.configured && (!health.priced || !health.budgeted)) return '服务尚未配置模型价格或费用上限。';
 return '稍后刷新服务状态。已保存的任务仍可查看。';
}
export function looksLikeServiceCredential(note: string): boolean {
 return /(?:\b(?:sk|ghp|github_pat)[-_][\w-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bBearer\s+[A-Za-z\d._~+/=-]{8,}|(?:api[_ -]?key|secret[_ -]?key|access[_ -]?token|密钥)\s*[:=：]\s*["']?[^\s"']{6,})/i.test(note);
}
export function serviceIssueIdFromHash(hash: string): string | null {
 return /^#\/settings\/usage\/service-issues\/([\w-]{1,100})$/.exec(hash)?.[1] ?? null;
}
export function serviceIssueHref(id: string) {return '#/settings/usage/service-issues/'+encodeURIComponent(id);}
