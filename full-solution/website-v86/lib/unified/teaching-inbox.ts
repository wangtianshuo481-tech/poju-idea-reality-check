import {z} from 'zod';
const id=z.string().regex(/^[\w-]{1,100}$/);
export const INBOX_PAGE_SIZE=20;
export const teachingInboxQuery=z.object({q:z.string().trim().max(100).default(''),skill:z.union([z.literal('all'),id]).default('all'),version:z.union([z.literal('all'),id]).default('all'),
 status:z.enum(['pending','returned','all']).default('pending'),sort:z.enum(['oldest','newest']).default('oldest'),offset:z.coerce.number().int().min(0).max(10000).default(0)}).strict();
export type InboxQuery=z.infer<typeof teachingInboxQuery>;
export const reviewResponseSchema=z.object({handinVersion:z.number().int().positive(),field:z.string().min(1).max(80).nullable(),comment:z.string().trim().min(1).max(2000)}).strict();
export type ReviewResponse=z.infer<typeof reviewResponseSchema>;
export function inboxQueryFrom(search:string):InboxQuery{const parsed=teachingInboxQuery.safeParse(Object.fromEntries(new URLSearchParams(search)));return parsed.success?parsed.data:teachingInboxQuery.parse({});}
export const inboxQueryString=(query:InboxQuery)=>new URLSearchParams(Object.entries(query).map(([k,v])=>[k,String(v)])).toString();
export const inboxListHref=(query:InboxQuery)=>'#/studio/inbox?'+inboxQueryString(query);
export const inboxWorkHref=(query:InboxQuery,versionId:string,handinId:string)=>'#/studio/inbox/'+versionId+'/'+handinId+'?'+inboxQueryString(query);
