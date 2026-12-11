import type {CapabilityMethod} from './capability-types';
import {checkCapabilityMerge} from './capability-merge';
/** Deterministic author instruction, not a model rewrite or parameter training.
 * Every original field and step remains intact; nothing is silently truncated. */
export function proposeAuthorCorrection(method:CapabilityMethod,feedback:string){const rule=feedback.trim();if(!rule||rule.length>490)throw Error('请用1—490字写出要新增的明确指导规则。');const candidate={...structuredClone(method),steps:[...method.steps,'作者纠正：'+rule]};const issues=checkCapabilityMerge(candidate,[]);if(issues.length)throw Error(issues.map(i=>i.message).join('；')+'。请在原编辑区整理步骤，原方法没有改变。');return{original:structuredClone(method),candidate,feedback:rule};}
export function canApplyAuthorCorrection(current:CapabilityMethod,original:CapabilityMethod,candidate:CapabilityMethod){return JSON.stringify(current)===JSON.stringify(original)&&!checkCapabilityMerge(candidate,[]).length&&JSON.stringify({...candidate,steps:original.steps})===JSON.stringify(original)&&candidate.steps.length===original.steps.length+1&&original.steps.every((s,i)=>candidate.steps[i]===s);}
