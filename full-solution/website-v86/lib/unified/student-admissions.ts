import {z} from 'zod';
import {taskMaterialGrants} from './task-materials';
import {taskMethodGrant} from './task-methods';
import {tutorAnswerSchema} from './guide-tutor';
import {studentAgentSchema,agentDeliverableSchema} from './student-agent';
import {revisionTargetSchema} from './workspace-delivery';
const text=(n:number)=>z.string().trim().max(n);
export const STUDENT_OPTIONS={
 education:[['high-school','高中在读'],['high-school-graduate','高中已毕业'],['bachelor-student','本科在读'],['bachelor','本科已毕业'],['master-student','硕士在读'],['master','硕士已毕业'],['doctor','博士在读或已毕业'],['other','其他'],['unsure','尚未确定']],
 target:[['bachelor','本科'],['transfer','本科编入'],['master','硕士'],['doctor','博士'],['professional','专业职学位'],['research-student','研究生（非学位课程）'],['language','日语学校'],['unsure','尚未确定']],
 field:[['computing','计算机与人工智能'],['engineering','工程与制造'],['materials','材料与能源'],['science','理学与数学'],['health','医学与健康'],['life','生命与农业'],['business','经济与经营'],['social','人文与社会'],['arts','艺术与设计'],['other','其他'],['unsure','尚未确定']],
 language:[['japanese','日语授课'],['english','英语授课'],['either','都可以'],['unsure','尚未确定']],
 region:[['any','不限地区'],['hokkaido','北海道'],['tohoku','东北'],['kanto','关东'],['chubu','中部'],['kansai','关西'],['chugoku-shikoku','中国与四国'],['kyushu','九州与冲绳']],
 budget:[['unsure','尚未确定'],['under-1m','每年 100 万日元以内'],['1m-2m','每年 100–200 万日元'],['over-2m','每年 200 万日元以上']],
 first:[['explore','寻找适合的学校与专业'],['labs','寻找研究室与导师'],['requirements','了解申请资格与时间'],['exams','准备语言与入学考试'],['research','准备研究计划'],['documents','整理申请材料'],['contact','准备联系学校或导师'],['apply','核对出愿操作']],
 exam:[['JLPT','JLPT'],['EJU','EJU'],['TOEFL','TOEFL'],['IELTS','IELTS'],['TOEIC','TOEIC'],['GRE','GRE'],['other','其他考试']],
 examState:[['not-taken','尚未参加'],['preparing','正在准备'],['awaiting','等待成绩'],['scored','已有成绩']],
} as const;
const option=(key:keyof typeof STUDENT_OPTIONS)=>text(60).refine(v=>v===''||STUDENT_OPTIONS[key].some(x=>x[0]===v));
export const studentProfileSchema=z.object({
 completed:z.boolean(),allowAI:z.boolean(),education:option('education'),currentSchool:text(160),currentMajor:text(160),graduation:text(7).refine(v=>!v||/^\d{4}-\d{2}$/.test(v)),
 materialIds:z.array(z.string().regex(/^[\w-]{1,100}$/)).max(3).default([]),
 target:option('target'),intake:text(7).refine(v=>!v||/^\d{4}-\d{2}$/.test(v)),field:option('field'),interests:text(1000),experience:text(2000),
 gpa:text(80),gpaScale:text(80),exams:z.array(z.object({type:option('exam'),status:option('examState'),score:text(200),date:text(7).refine(v=>!v||/^\d{4}-\d{2}$/.test(v))}).strict()).max(10),
 language:option('language'),region:option('region'),budget:option('budget'),funding:z.enum(['','yes','no','unsure']),
 consideredSchool:text(240),first:option('first'),goal:text(1000),constraints:text(1000),
}).strict();
export type StudentProfile=z.infer<typeof studentProfileSchema>;
export const workspaceMessageSchema=z.object({taskMaterials:taskMaterialGrants.optional(),taskMethod:taskMethodGrant.optional(),thread:z.string().regex(/^[\w-]{1,100}$/),question:text(4000).min(1),state:z.enum(['queued','ready','failed','cancelled','unknown']),answer:tutorAnswerSchema.extend({mode:z.enum(['explain','clarify','out_of_scope','unverified']),citations:z.array(z.object({sourceId:text(120),title:text(300),quote:text(400)})).max(4)}).nullable(),agent:studentAgentSchema.nullable().default(null),deliverables:z.array(agentDeliverableSchema).max(3).default([]),basisHash:text(64),archiveHash:z.string().regex(/^[a-f0-9]{64}$/).optional(),profileVersion:z.number().int().nonnegative(),revisionTarget:revisionTargetSchema.optional(),revisionProposal:agentDeliverableSchema.nullable().optional(),appliedRevision:z.number().int().positive().nullable().optional(),jobId:z.string().regex(/^[\w-]{1,100}$/).nullable(),askedAt:text(40),finishedAt:text(40).nullable(),message:text(500).nullable(),sample:z.boolean()}).strict();
export const emptyStudentProfile=():StudentProfile=>({completed:false,allowAI:false,materialIds:[],education:'',currentSchool:'',currentMajor:'',graduation:'',target:'',intake:'',field:'',interests:'',experience:'',gpa:'',gpaScale:'',exams:[],language:'',region:'',budget:'',funding:'',consideredSchool:'',first:'',goal:'',constraints:''});
/** Generic workflow, not an institution's admissions requirements or a claim of eligibility. */
export const ADMISSIONS_WORKFLOW=[
 {id:'choose',title:'确定升学方向',detail:'结合个人情况比较课程、学校、研究室和导师。',source:'https://www.studyinjapan.go.jp/en/search-for-schools/school_search.php?lang=en'},
 {id:'verify',title:'核对当年申请要求',detail:'按入学年份、课程与选拔类别查募集要项；旧年度仅供参考。',source:'https://www.jpss.jp/en/search/?search_x=1&tb=2'},
 {id:'prepare',title:'准备材料与联系',detail:'区分本人、推荐人和学校负责的材料，按需要准备联系草稿。',source:'https://gradadmissions.stanford.edu/apply/application-overview'},
 {id:'submit',title:'核对并提交出愿',detail:'核对学校系统、网上提交、缴费、推荐信与邮寄各自期限。',source:'https://e-apply.jp/'},
 {id:'receipt',title:'保存回执与后续安排',detail:'以校方回执记录提交、缴费、材料到达与受理状态。',source:'https://www.ucaro.net/'},
] as const;
export const ADMISSIONS_RESOURCES=[
 ['Study in Japan','学校与课程检索','https://www.studyinjapan.go.jp/en/search-for-schools/school_search.php?lang=en'],
 ['JPSS','大学与大学院检索','https://www.jpss.jp/en/search/'],
 ['JPCUP','学校、费用与学生支持','https://jpcup.niad.ac.jp/advanced-search.html'],
 ['マイナビ進学','研究主题与研究室','https://shingaku.mynavi.jp/zenkoku/search/seminar/'],
 ['researchmap','研究者公开资料','https://researchmap.jp/'],
 ['e-APPLY','出愿操作说明','https://e-apply.jp/'],
 ['UCARO','多校出愿与状态确认','https://www.ucaro.net/'],
 ['TAO','在线申请系统','https://admissions-office.net/'],
] as const;
