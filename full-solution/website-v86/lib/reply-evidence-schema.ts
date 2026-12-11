import {z} from 'zod';
import {boundGroundingSchema} from './grounding-types';
import {REPLY_NEXT_ACTIONS} from './reply-reliability-types';
const hash=z.string().regex(/^[a-f0-9]{64}$/),id=z.string().min(1).max(145).regex(/^[\w-]+$/);
const ids=(max:number)=>z.array(id).max(max).refine(v=>new Set(v).size===v.length);
const block={kind:z.enum(['paragraph','code']),start:z.number().int().nonnegative(),end:z.number().int().positive(),textHash:hash,sourceIds:ids(4),segmentIds:ids(32)};
const common={nextActions:z.array(z.enum(REPLY_NEXT_ACTIONS)).max(4).refine(v=>new Set(v).size===v.length),checks:z.object({version:z.literal(1),kind:z.literal('deterministic'),checkedConstraints:z.number().int().nonnegative().max(100),coverage:z.literal('explicit_revision_patterns_only'),semanticVerification:z.literal('not_performed')}).strict().optional()};
export const replyEvidenceSchema=z.union([
 z.object({version:z.literal(1),contract:z.literal('blocks_v3'),blocks:z.array(z.object(block).strict()).min(1).max(40),...common}).strict(),
 z.object({version:z.literal(2),contract:z.literal('blocks_v4'),blocks:z.array(z.object({...block,grounding:boundGroundingSchema}).strict()).min(1).max(40),...common}).strict()
]).superRefine((e,c)=>{if(e.blocks.reduce((n,b)=>n+('grounding'in b?b.grounding.quotes.length:0),0)>12)c.addIssue({code:'custom',message:'原句定位超过上限'});});
