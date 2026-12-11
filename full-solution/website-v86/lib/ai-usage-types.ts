export type AIUsageState = 'reserved' | 'in_flight' | 'settled' | 'unknown' | 'not_sent' | 'blocked';
export interface AIUsagePolicy {
    version: number;
    dailyRequests: number;
    maxWaiting: number;
    dailyOutputLimit: number | null;
    updatedAt: string | null;
}
export interface AIUsageEntry {
    id: string;
    generation: number;
    operationId: string;
    requestHash: string;
    route: string;
    category: string;
    day: string;
    requestedModel: string;
    reportedModel: string | null;
    responseId: string | null;
    maxOutput: number;
    state: AIUsageState;
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
    cachedTokens: number | null;
    reasoningTokens: number | null;
    policyVersion: number;
    version: number;
    reason: string | null;
    createdAt: string;
    updatedAt: string;
    currency: null;
    amount: null;
    pricingStatus: 'unconfigured';
}
export interface AIUsageTotals {
    calls: number;
    issued: number;
    waiting: number;
    accountWaiting: number;
    unknown: number;
    blocked: number;
    notSent: number;
    knownInput: number;
    knownOutput: number;
    knownTotal: number;
    heldOutput: number;
    accountedOutput: number;
    legacyClaims: number;
    unlinkedClaims: number;
    legacyUnattributed: number;
}
export interface AIUsagePage {
    scope: {
        ownerKey: string;
        generation: number;
        day: string;
    };
    policy: AIUsagePolicy;
    totals: AIUsageTotals;
    entries: AIUsageEntry[];
    waitingEntries: AIUsageEntry[];
    nextCursor: string | null;
    asOf: string;
    money: {
        balance: null;
        charged: null;
        currency: null;
        rechargeAvailable: false;
        pricingStatus: 'unconfigured';
    };
    coverage: 'since_writer21';
}
export const DEFAULT_AI_POLICY: AIUsagePolicy = { version: 0, dailyRequests: 50, maxWaiting: 50, dailyOutputLimit: null, updatedAt: null };
