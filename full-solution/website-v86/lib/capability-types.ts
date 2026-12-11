// Content/methods, ownership, per-self permission and per-request use are separate.
export type CapabilityDependency = 'conversation' | 'selected_text' | 'web_search' | 'image' | 'audio' | 'schedule';
export interface CapabilitySource {
    id: string;
    title: string;
    kind: 'document' | 'video' | 'audio' | 'url' | 'case' | 'template' | 'course' | 'quiz';
    url?: string;
    text: string;
    readStatus: 'provided_text' | 'link_only';
    hash: string;
}
export interface CapabilityMethod {
    id: string;
    name: string;
    description: string;
    appliesTo: string;
    inputs: string;
    steps: string[];
    output: string;
    limits: string;
    sourceIds: string[];
    dependencies: CapabilityDependency[];
    needsUserMaterial: boolean;
}
export interface CapabilityContent {
    name: string;
    description: string;
    audience: string;
    creatorName: string;
    sharedSourceIds: string[];
    sources: CapabilitySource[];
    methods: CapabilityMethod[];
    priceYen: number;
    license: string;
}
// Original legal files may be intentionally absent from model context, but
// must survive publishing and portable delivery, including split long files.
export function capabilityLegalSource(title:string){return /^(?:license|licence|copying|notice)(?:[.\-（]|$)/i.test(title.replace(/（完整原件第\d+\/\d+段）$/,'').split('/').at(-1)??'')||/外部.*来源说明/.test(title);}
// Export-only provenance, never a grant, entitlement or restorable author claim.
// Site derivative authoring needs a persistent provenance contract; unsupported
// here. External download/modification/redistribution permissions remain intact.
export interface CapabilityMarketOrigin {
    kind: 'market_offer';
    version: 1;
    productId: string;
    offerId: string;
    contentHash: string;
    allowDownload: boolean;
    allowModify: boolean;
    allowRedistribute: boolean;
    siteImportPolicy: 'existing_entitlement_not_author_draft';
}
export interface CreatorCard {
    id: string;
    name: string;
    bio: string;
    kind: string;
    version: number;
    createdAt: string;
    updatedAt: string;
}
export interface CapabilityRelease {
    attribution?:import('./capability-attribution').CapabilityAttribution;
    id: string;
    number: number;
    content: CapabilityContent;
    hash: string;
    visibility: 'preview' | 'private';
    review: 'creator_confirmed_not_platform_certified';
    createdAt: string;
}
export interface CapabilityPackage {
    attribution?:import('./capability-attribution').CapabilityAttribution;
    marketAccess?:{active:boolean;reason?:string;requestLimit?:number;requestsUsed?:number};
    marketDelivery?:import('./server/market-access').MarketDelivery;
    id: string;
    content: CapabilityContent;
    version: number;
    releases: CapabilityRelease[];
    createdAt: string;
    updatedAt: string;
}
export interface CapabilityGrant {
    id: string;
    packageId: string;
    releaseId: string;
    mode: 'author' | 'trial' | 'free' | 'market';
    marketDelivery?:import('./server/market-access').MarketDelivery;
    expiresAt?: string;
    version: number;
    createdAt: string;
}
export interface CapabilityBinding {
    id: string;
    selfId: string;
    packageId: string;
    releaseId: string;
    grantId: string;
    enabled: boolean;
    version: number;
    createdAt: string;
    updatedAt: string;
}
export interface CapabilityUse {
    market?:import('./server/market-access').MarketDelivery;
    bindingId: string;
    bindingVersion: number;
    packageId: string;
    releaseId: string;
    releaseHash: string;
    skillId: string;
    label: string;
    sourceIds: string[];
    selection: 'explicit' | 'natural_language';
}
export interface CapabilitySelection {
    bindingId: string;
    skillId: string;
}
export type CapabilityJudgment = 'pass' | 'needs_work' | 'not_checked';
export interface CapabilityReview {
    id: string;
    selfId: string;
    runId: string;
    runVersion: number;
    packageId: string;
    releaseId: string;
    releaseHash: string;
    skillId: string;
    taskKind: 'trial' | 'new_task';
    judgments: { method: CapabilityJudgment; facts: CapabilityJudgment; feedback: CapabilityJudgment; fit: CapabilityJudgment };
    issues: string;
    revisionNotes: string;
    inputHash: string;
    outputHash: string;
    recordOrigin: 'creator_self_review_not_platform_certified';
    executionEvidence: 'committed_model_run';
    version: 1;
    createdAt: string;
}
export interface CapabilityLibrary {
    creator: CreatorCard | null;
    packages: CapabilityPackage[];
    grants: CapabilityGrant[];
    bindings: CapabilityBinding[];
    reviews: CapabilityReview[];
    payment: {
        available: false;
        reason: string;
    };
    catalogScope: 'current_private_account';
}
export const CAPABILITY_DEPENDENCIES: Record<CapabilityDependency, {
    label: string;
    available: boolean;
    reason: string;
}> = {
    conversation: { label: 'AI对话', available: true, reason: '沿用网站模型，发送时检查配置和额度。' },
    selected_text: { label: '已确认的材料文字', available: true, reason: '读取本轮明确选择的文字；不会自动读整库。' },
    web_search: { label: '本方法内自动联网', available: false, reason: '公开搜索已有独立入口；本方法不自动把私人上下文送去联网。' },
    image: { label: '图片理解', available: false, reason: '当前对话尚未接通图片内容输入。' },
    audio: { label: '录音／视频转写', available: false, reason: '需先提供经本人核对的文字稿，不能假装听过或看过。' },
    schedule: { label: '定时执行', available: false, reason: '尚未接通真实定时任务。' }
};
export const CAPABILITY_KINDS = ['document', 'video', 'audio', 'url', 'case', 'template', 'course', 'quiz'] as const;

