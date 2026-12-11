import type {Run} from '../lib/world-types';

/** Read-only explanation from fields already stored on the run. No provider body or secrets. */
const GENERIC_ADVICE='本次没有保存为完成的答复。原输入仍保留；错误说明与下面的记录只反映已保存状态，不证明内容质量或实际扣费。';
/** Advice for a known failure code, or null when only the generic note applies. */
export function specificFailureAdvice(code:string):string|null{const text=failureAdvice(code);return text===GENERIC_ADVICE?null:text;}
export function failureAdvice(code:string):string{
 if(code==='provider_empty'||code==='provider_output')return '已收到服务响应，但内容为空或无法读取；这与无法连接服务不同。没有把它保存成完成的答复。';
 if(code==='provider_auth'||code==='model_not_configured')return '需要先核对服务连接或账户配置；反复重试同一请求通常不能解决配置问题。';
 if(code==='provider_rate')return '服务暂时限制了请求。保留原输入，稍后由你决定是否重试；系统不会自动反复请求。';
 if(code==='provider_network'||code==='provider_timeout'||code==='interrupted')return '未取得可用的完整响应，不能据此判断服务是否计费。可以先核对原任务；重试仍可能再次消耗用量。';
 if(code==='model_incomplete')return '服务标记生成未完成，未把半篇内容当作成稿。可以调整篇幅或要求后重新发送；重试原任务会保留原模式。';
 if(code==='reply_too_long')return '回复超过这次选择的长度范围，因此没有截断保存。需要更长内容时，可在输入区明确选择长文模式，再作为新请求发送。';
 if(code==='reply_condition_mismatch')return '回复未通过本次有限的原始条件检查，没有保存成完成的答复。此检查不能代替你核对所有语义与事实。';
 if(code==='quote_not_exact')return '回复里引用的原句在已提供的资料中找不到（排版差异已放宽，但改写、省略号拼接或改动字词仍不算原句），所以没有保存。原输入保留，可以直接重新发送，或要求“不要直接引用原句”。重新发送会再次消耗用量。';
 if(code==='quote_identity')return '回复把资料、AI旧稿或推断标成了你的原话（或反过来），身份无法核对，所以没有保存。原输入保留；可以重新发送，或说明哪些是你本人的话。';
 if(code==='quote_out_of_scope'||code==='source_out_of_scope'||code==='segment_out_of_scope')return '回复引用了本轮没有提供正文的来源，没有保存。请先确认资料已选中并有正文，再决定是否重新发送。';
 if(code==='quote_contract')return '回复的引用数量或结构超出本轮限制，没有保存。原输入保留；可以缩小问题范围后重新发送。';
 if(code==='model_output_limit')return '回复在达到输出上限时被截断，没有把半篇当作成稿。可以分成几部分请求，或对长内容使用“分段报告”。重新发送会再次消耗用量。';
 if(code==='model_json'||code==='model_schema')return '收到的回复格式不完整（常见于长内容被截断），没有保存。可以缩短要求或使用“分段报告”后重新发送；重新发送会再次消耗用量。';
 if(code==='context_changed'||code==='selection_changed')return '原任务的资料或授权范围已变化。先核对当前资料与选择，再决定发起新请求；不能靠重试恢复旧权限。';
 return GENERIC_ADVICE;
}
export function RunFailureInfo({run}:{run:Run}){
 const usage=run.usage,hasUsage=usage&&[usage.inputTokens,usage.outputTokens,usage.totalTokens].every(value=>Number.isFinite(value)&&value>=0);
 return <details className="studio-run-failure-info"><summary>查看失败说明与用量记录</summary><p>{failureAdvice(run.error?.code??'')}</p><dl><dt>错误编号</dt><dd>{run.error?.code??'未保存'}</dd><dt>运行记录</dt><dd style={{overflowWrap:'anywhere',marginInlineStart:0}}>{run.id}</dd><dt>已记录尝试次数</dt><dd>{run.attempt??1}</dd><dt>这次选择的回复范围</dt><dd>{run.responseMode==='long_v1'?'长文，最多3000个系统字符':'普通回复，最多1200个系统字符'}</dd></dl>{hasUsage?<p>此运行保存的用量：输入{usage.inputTokens}、输出{usage.outputTokens}、合计{usage.totalTokens} tokens。这不是收费或退款凭据，旧记录也可能保留较早尝试的用量。</p>:<p>没有可核对的用量记录。未知不等于零消耗，也不能据此判断已扣费或已退款。</p>}<p>这里只展示保存下来的记录；较早失败的精确原因可能无法追溯。</p></details>;
}
