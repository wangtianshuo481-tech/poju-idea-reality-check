import {z} from 'zod';
export const OPS_CATEGORIES=['failure','cost','human','material','quality','rights','experience','service'] as const;
export const OPS_LABELS={failure:'失败任务',cost:'费用待确认',human:'作品待人工复核',material:'资料处理失败',quality:'方法质量反馈',rights:'方法材料许可待核',experience:'体验反馈',service:'服务问题'} as const;
export const OPS_STATUS={open:'待处理',working:'处理中',reviewed:'已核对'} as const;
export const opsCategory=z.enum(OPS_CATEGORIES),opsStatus=z.enum(['open','working','reviewed']);
export const opsReviewSchema=z.object({category:opsCategory,sourceId:z.string().regex(/^[\w-]{1,100}$/),sourceToken:z.string().max(300),status:opsStatus,note:z.string().trim().min(8).max(1200),at:z.string().datetime(),restored:z.boolean()}).strict();
export type OpsReview=z.infer<typeof opsReviewSchema>;
export const serviceIssueReason=z.enum(['service_unavailable','usage_unconfirmed','access_blocked']);
const issueThread=z.string().regex(/^[\w-]{1,100}$/).refine(thread=>thread!=='shared');
export const serviceIssueInput=z.object({reason:serviceIssueReason,note:z.string().trim().max(1200).default(''),thread:issueThread.optional()}).strict();
export const serviceIssueSchema=z.object({reason:serviceIssueReason,note:z.string().max(1200),thread:issueThread.nullable(),restored:z.boolean()}).strict();
export type ServiceIssueReason=z.infer<typeof serviceIssueReason>;
export type ServiceIssueView=z.infer<typeof serviceIssueSchema>&{
 id:string;createdAt:string;status:z.infer<typeof opsStatus>;review:OpsReview|null;reviewVersion:number;sourceToken:string;href:string;
};
export type ServiceIssueList={items:ServiceIssueView[];offset:number;nextOffset:number|null};
export const OPS_PAGE=20;
export function effectiveReview(token:string,r:OpsReview|null){return r&&!r.restored&&r.sourceToken===token?r.status:'open';}
/** JSON-only supported writes. No arbitrary route or raw upload receipts. */
export function recoveryPath(path:string){return /^\/growth\/projects(?:\/[\w-]{1,100}(?:\/(?:methods|adopt|actions|handoffs)|\/actions\/[\w-]{1,100}\/review|\/handoffs\/[\w-]{1,100}\/forget)?)?$/.test(path)||path==='/guidance'||/^\/shared-skills\/[\w-]+\/start$/.test(path)||/^\/guidance\/[\w-]+\/(attempts|steps\/[\w-]+\/support)$/.test(path)||/^\/explorations\/[\w-]+\/(revise|resume)$/.test(path)||/^\/workspace\/conversations\/[\w-]+\/exploration\/start$/.test(path)||/^\/explorations\/[\w-]+\/candidates\/[\w-]+\/workspace-adopt$/.test(path)||path==='/materials/from-url'||/^\/materials\/[\w-]+\/process$/.test(path)||/^\/workspace\/conversations\/[\w-]{1,100}$/.test(path)||/^\/workspace\/tasks\/(task|plan)\/[\w-]{1,100}\/manage$/.test(path)||path==='/workspace/arrangement/apply'||/^\/workspace\/conversations\/[\w-]+\/selves$/.test(path)||path==='/operations/service-issues'||path==='/workspace/start'||/^\/workspace\/conversations\/[\w-]+\/(materials|methods)$/.test(path)||/^\/market\/interests(?:\/[\w-]+\/(?:events|start))?$/.test(path)||/^\/experience(?:\/[\w-]+\/events)?$/.test(path)||/^\/(library\/(saved|collections)|learning-paths|teaching\/inbox|skills\/[\w-]+\/(release-review|publish))(\/|$)/.test(path)||/^\/ref\/rosters\/(publish|batches\/[\w-]+\/withdraw)$/.test(path)||/^\/skills\/[\w-]+\/teaching-plan\/apply$/.test(path)||/^\/workspace\/conversations\/[\w-]+\/[\w-]+\/artifacts\/[0-2]\/(revisions|restore|proposals\/[\w-]+\/accept)$/.test(path)||/^\/workspace\/evidence\/[\w-]+\/check$/.test(path)||path==='/workspace/skills/add'||path==='/workspace/projects'||path==='/skills/platform-method'||/^\/guidance\/[\w-]+\/practice$/.test(path)||/^\/skills\/[\w-]+\/delivery\/(enable|trials|trials\/[\w-]+\/review|feedback|feedback\/[\w-]+\/resolve)$/.test(path)||/^\/workspace\/context\/[\w-]+\/apply$/.test(path)||/^\/usage\/(program|trial|request)$/.test(path)||/^\/operations\/[\w-]+\/[\w-]+\/review$/.test(path);}
