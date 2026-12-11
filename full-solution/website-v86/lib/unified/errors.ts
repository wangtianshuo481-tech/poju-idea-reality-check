// Error codes of the unified API (2026-11-12). Every response is {data, error, request_id}; error carries one of these
// codes, a message for the person and what they can do next. Stack traces, keys and a provider's raw error text are
// never returned. Pure: no I/O.

export const ERROR_CODES=['AUTH_REQUIRED','FORBIDDEN','NOT_FOUND','VERSION_CONFLICT','IDEMPOTENCY_CONFLICT','INVALID_FILE','PROVIDER_UNAVAILABLE','SOURCE_UNAVAILABLE','BUDGET_UNCONFIGURED','PRICE_MISSING','BUDGET_EXCEEDED','CANCELLED','VALIDATION_FAILED','REQUIRES_USER_INPUT','RATE_LIMITED','STATE_CONFLICT','DEMO_ONLY','PRECONDITION_FAILED'] as const;
export type ErrorCode=typeof ERROR_CODES[number];
export const ERROR_STATUS:Record<ErrorCode,number>={AUTH_REQUIRED:401,FORBIDDEN:403,NOT_FOUND:404,VERSION_CONFLICT:409,IDEMPOTENCY_CONFLICT:409,INVALID_FILE:400,PROVIDER_UNAVAILABLE:503,SOURCE_UNAVAILABLE:502,BUDGET_UNCONFIGURED:402,PRICE_MISSING:402,BUDGET_EXCEEDED:402,CANCELLED:409,VALIDATION_FAILED:400,REQUIRES_USER_INPUT:422,RATE_LIMITED:429,STATE_CONFLICT:409,DEMO_ONLY:403,PRECONDITION_FAILED:412};
/** What the person can do next, shown under the message. */
export const NEXT_STEP:Record<ErrorCode,string>={
 AUTH_REQUIRED:'请重新登录后再试。',
 FORBIDDEN:'这项内容不属于你，或你没有这项权限。',
 NOT_FOUND:'它可能已被删除。请返回列表刷新。',
 VERSION_CONFLICT:'内容已经有新的变化。请刷新后再改，你的输入还在。',
 PRECONDITION_FAILED:'你看到的不是最新的一版：请刷新后再改，你的输入还在。',
 IDEMPOTENCY_CONFLICT:'同一次操作的内容变了。请刷新后重新提交。',
 INVALID_FILE:'请换一个文件，或检查文件类型和大小。',
 PROVIDER_UNAVAILABLE:'AI 服务暂时不可用或没有连接。已完成的部分已经保存。',
 SOURCE_UNAVAILABLE:'来源网页打不开，已记下链接和失败原因，没有用其他内容代替。',
 BUDGET_UNCONFIGURED:'请查看「使用与额度」；服务配置由站点运营者处理。',
 PRICE_MISSING:'请联系站点运营者核对模型费用。',
 BUDGET_EXCEEDED:'请查看「使用与额度」。已完成成果仍可编辑、保存和导出。',
 CANCELLED:'这项任务已经取消。',
 VALIDATION_FAILED:'请按提示修改后再提交。',
 REQUIRES_USER_INPUT:'需要你先补充一条关键信息。',
 RATE_LIMITED:'请求太频繁，请稍后再试。',
 STATE_CONFLICT:'当前状态不允许这项操作。请刷新查看最新状态。',
 DEMO_ONLY:'这是示例空间，不能用于真实事项。',
};
export class UnifiedError extends Error{
 code:ErrorCode;status:number;detail?:Record<string,unknown>;
 constructor(code:ErrorCode,message:string,detail?:Record<string,unknown>){super(message);this.code=code;this.status=ERROR_STATUS[code];this.detail=detail;}
}
export function uFail(code:ErrorCode,message:string,detail?:Record<string,unknown>):never{throw new UnifiedError(code,message,detail);}
export type ErrorText={message:string;next:string};
export type Envelope<T>={data:T|null;error:ErrorText&{code:ErrorCode;sourceText?:ErrorText;detail?:Record<string,unknown>}|null;request_id:string};
