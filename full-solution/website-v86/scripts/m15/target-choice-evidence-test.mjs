// Option values remain student statements, not official source evidence.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
const {targetTerms,evidenceFor,checkFacts,notOriginal}=await import('../../lib/unified/evidence-check.ts');
let checks=0;
const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const target={targetYear:'2027-10',degree:"Master's",category:'General'};
const documentFor=(category='一般選抜',month=10,year=2027)=>`${year}年度 修士課程 ${category} 募集要項\n\n${year}年${month}月入学 修士課程 ${category}。出願期間は八月です。`;

for(const value of ['2027-04','2027年4月','令和9年4月','２０２７－０４']){
 const terms=targetTerms({...target,targetYear:value});
 eq([terms.year,terms.month],[2027,4],value+' retains its exact calendar month');
 eq(evidenceFor('admission',documentFor('一般選抜',4),{...target,targetYear:value}).status,'checked',value+' matches the stated official intake');
 eq(evidenceFor('admission',documentFor('一般選抜',10),{...target,targetYear:value}).status,'pending',value+' cannot use an annual heading to mask a wrong explicit month');
}
eq(targetTerms({...target,targetYear:'2027'}).month,null,'old year-only targets stay year-only');
eq(evidenceFor('admission',documentFor('一般選抜',10),{...target,targetYear:'2027'}).status,'checked','old year-only target still accepts a document for that year');
eq(evidenceFor('admission','2027年度 修士課程 一般選抜 募集要項。出願期間は八月です。',{...target,targetYear:'2027-04'}).status,'checked','annual April fallback remains when the source does not specify another month');
eq(evidenceFor('admission','2027年度秋 修士課程 一般選抜 募集要項。2027年9月入学の出願期間は八月です。',target).status,'pending','autumn fallback cannot mask an explicit September source for October');
eq(evidenceFor('admission',documentFor('一般選抜',10,2028),target).status,'pending','a different source year remains unverified');
eq(evidenceFor('admission','2027年度 修士課程 一般選抜 募集要項。2027年4月入学は実施しません。2027年10月入学の出願期間は八月です。',{...target,targetYear:'2027-04'}).status,'pending','an explicitly excluded month cannot fall back to an annual heading');

const categories=[
 ['一般選抜',['General','General selection','General admission','普通选拔','一般選抜']],
 ['外国人留学生特別選抜',['International student','International student selection','留学生特别选拔','留学生特別選抜']],
 ['社会人選抜',['Working adult','Working-adult selection','Working adult selection','社会人选拔','社会人選抜']],
 ['推薦選抜',['Recommendation','Recommendation selection','推荐选拔','推薦選抜']],
];
for(const [official,values]of categories)for(const category of values){
 const result=evidenceFor('admission',documentFor(official),{...target,category});
 eq(result.status,'checked',category+' matches only through the corresponding official category words');
 ok(result.matches.find(match=>match.key==='category')?.found,category+' retains actual source category evidence');
}
eq(evidenceFor('admission',documentFor('General selection'),target).status,'checked','previously supported full English general category remains valid source wording');
eq(evidenceFor('admission',documentFor('General'),target).status,'pending','loose General wording is not an official category phrase');
for(const category of ['不确定','未定','unsure']){
 const result=evidenceFor('admission',documentFor(),{...target,category});
 eq(result.status,'pending',category+' is never confirmation');
 ok(result.reasons.includes('category_unset'),category+' remains explicitly undecided');
}
for(const targetYear of ['不确定','未定','unsure']){
 const result=evidenceFor('admission',documentFor(),{...target,targetYear});
 eq(result.status,'pending',targetYear+' has no fabricated year');
 ok(result.reasons.includes('year_unset'),targetYear+' remains an unset year');
}
eq(evidenceFor('admission','2027年10月入学 修士課程 外国人留学生特別選抜。出願期間は八月です。',target).status,'pending','choosing General does not authorize another official category');
eq(evidenceFor('admission','2027年10月入学 修士課程 外国人留学生特別選抜は実施しません。出願期間については大学にお問い合わせください。',{...target,category:'International student'}).status,'pending','source exclusion checks remain intact');
eq(evidenceFor('admission','2027年10月入学 一般選抜 募集要項。修士の学位を有する者が出願できます。出願期間は八月です。',target).status,'pending','eligibility degree is not evidence for the offered course');
eq(evidenceFor('admission','General / Master / 2027-10',target).status,'pending','selected option values are not an official admission paragraph');
eq(checkFacts('「出願期間は八月です」',[])[0].note,'not_found','options do not create quoted source documents');
eq(notOriginal({license:'own_work'},'student-draft',null),'own','student-authored input remains ineligible as an official original');
const degreeDocument=(course,extra='')=>`2027年度 ${course} 一般選抜 募集要項\n\n2027年10月入学 ${course} 一般選抜。出願期間は八月です。${extra}`;
for(const degree of ['研究生（非学位）','研究生（非學位）','Research student (non-degree)']){
 const selected={...target,degree};
 eq(evidenceFor('admission',degreeDocument('研究生'),selected).status,'checked',degree+' can match an explicitly offered non-degree research-student programme');
 eq(evidenceFor('admission',degreeDocument('修士課程'),selected).status,'pending',degree+' cannot match a different offered degree');
 eq(evidenceFor('admission',degreeDocument('修士課程','研究生として在籍した者は出願できます。'),selected).status,'pending',degree+' prior-enrollment eligibility is not an offered course');
 eq(evidenceFor('admission',degreeDocument('修士課程','研究生を修了した者は出願できます。'),selected).status,'pending',degree+' completed-study eligibility stays excluded');
}
for(const degree of ['专业学位','専門職学位','Professional degree']){
 const selected={...target,degree};
 eq(evidenceFor('admission',degreeDocument('専門職学位課程'),selected).status,'checked',degree+' can match the official professional-degree course');
 eq(evidenceFor('admission',degreeDocument('専門職大学院'),selected).status,'checked',degree+' accepts the official professional graduate-school wording');
 eq(evidenceFor('admission',degreeDocument('修士課程'),selected).status,'pending',degree+' cannot silently use a regular master course');
 eq(evidenceFor('admission',degreeDocument('修士課程','専門職学位課程を修了した者は出願できます。'),selected).status,'pending',degree+' eligibility wording does not establish an offered professional course');
 eq(evidenceFor('admission',degreeDocument('修士課程','専門職学位を有する者は出願できます。'),selected).status,'pending',degree+' holding a prior degree is not course evidence');
}
for(const degree of ['研究生','Research student','不确定','未定','unsure']){
 eq(targetTerms({...target,degree}).degree,[],degree+' is not silently assigned a new degree route');
 eq(evidenceFor('admission',degreeDocument('研究生'),{...target,degree}).status,'pending',degree+' cannot confirm an unknown or ambiguous target');
}
eq(evidenceFor('admission','Research student (non-degree) / 2027-10 / General selection',{...target,degree:'Research student (non-degree)'}).status,'pending','non-degree option strings alone are not official source evidence');
eq(evidenceFor('admission','Professional degree / 2027-10 / General selection',{...target,degree:'Professional degree'}).status,'pending','professional option strings alone are not official source evidence');
console.log(JSON.stringify({passed:true,checks,networkRequests:0,productionWrites:0}));
