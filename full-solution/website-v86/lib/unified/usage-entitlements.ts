import {z} from 'zod';
export const trialPolicyInput=z.object({enabled:z.boolean(),rounds:z.number().int().min(1).max(5),days:z.number().int().min(1).max(30),members:z.number().int().min(1).max(20),memberLimit:z.number().int().min(50000).max(1000000),poolLimit:z.number().int().min(50000).max(5000000)}).strict();
export type TrialPolicyInput=z.infer<typeof trialPolicyInput>;
export const TRIAL_DEFAULT:TrialPolicyInput={enabled:false,rounds:3,days:7,members:5,memberLimit:100000,poolLimit:500000};
/** Internal provider cost, never a customer charge or a quoted task price. Preserve micro-unit precision. */
export function exactMoney(micro:number,currency='USD'){return currency+' '+(micro/1000000).toFixed(6).replace(/0+$/,'').replace(/\.$/,'.00');}
export const USAGE_FREE=['状态查询','手动编辑','保存与版本历史','文件导出'] as const;
