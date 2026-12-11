import {z} from 'zod';
const id=z.string().regex(/^[\w-]{1,100}$/);
export const PATH_LIMIT=100,PATH_UNIT_LIMIT=12;
export const pathTargetSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('version'),id}).strict(),z.object({kind:z.literal('share'),id}).strict(),
]);
export type PathTarget=z.infer<typeof pathTargetSchema>;
export const pathUnitSchema=z.object({id,target:pathTargetSchema,label:z.string().max(400),note:z.string().max(600),planId:id.nullable(),
 skipped:z.object({reason:z.string().trim().min(3).max(600),at:z.string().datetime()}).strict().nullable()}).strict();
export const learningPathSchema=z.object({title:z.string().trim().min(1).max(160),goal:z.string().trim().max(1000),
 mode:z.enum(['ordered','flexible']),state:z.enum(['active','paused','archived']),units:z.array(pathUnitSchema).min(1).max(PATH_UNIT_LIMIT)
 .refine(xs=>new Set(xs.map(x=>x.id)).size===xs.length),createdAt:z.string().datetime()}).strict();
export type LearningPathData=z.infer<typeof learningPathSchema>;
export type PathUnit=z.infer<typeof pathUnitSchema>;
export const pathCreateSchema=z.object({title:z.string().trim().min(1).max(160),goal:z.string().trim().max(1000).default(''),
 mode:z.enum(['ordered','flexible']).default('ordered'),savedIds:z.array(id).min(1).max(PATH_UNIT_LIMIT).refine(xs=>new Set(xs).size===xs.length)}).strict();
export const pathEditSchema=z.object({version:z.number().int().positive(),title:z.string().trim().min(1).max(160),goal:z.string().trim().max(1000),mode:z.enum(['ordered','flexible']),
 units:z.array(z.object({id,note:z.string().max(600)}).strict()).min(1).max(PATH_UNIT_LIMIT).refine(xs=>new Set(xs.map(x=>x.id)).size===xs.length)}).strict();
export const pathTargetVersion=(target:PathTarget)=>target.kind==='share'?'sv-'+target.id:target.id;
/** Progress uses actual own task states. Skipped units remain distinct from completed units. */
export function pathProgress(path:LearningPathData,states:Map<string,string>){
 const units=path.units.map(unit=>({id:unit.id,state:unit.skipped?'skipped':unit.planId?states.get(unit.id)??'missing':'not_started'}));
 const completed=units.filter(unit=>unit.state==='completed').length,skipped=units.filter(unit=>unit.state==='skipped').length;
 return{total:units.length,completed,skipped,units,next:units.find(unit=>unit.state!=='completed'&&unit.state!=='skipped')?.id??null};
}
