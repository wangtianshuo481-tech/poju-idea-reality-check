// 2026-11-07: how the composer reads an input once a draft exists (before any call). A remark is handled on the draft,
// an explicit request for another piece becomes a linked draft, new information revises, everything else is talk.
// Found in the browser: "模拟面试老师追问…" was read as "write a new piece" ("模拟" contains "拟", "面试" looks like a deliverable).
import assert from 'node:assert/strict';
const {looksLikeDraft,looksLikeDerive,looksLikeRemark,looksLikeUpdate,homeIntent,matchSelf}=await import('../../components/poju/poju-api.ts');
const mode=t=>looksLikeRemark(t)?'update':looksLikeDraft(t)&&looksLikeDerive(t)?'derive':looksLikeUpdate(t)?'update':'chat';
const cases=[
 ['模拟面试老师追问：你说的“30%”依据是什么？','update'],
 ['老师说第二节的方法写得不清楚','update'],
 ['根据修订后的研究计划写一份3分钟口述稿，面向面试老师。','derive'],
 ['帮我准备一段面试时的自我介绍','derive'],
 ['现在每周只有5小时了','update'],
 ['这个方向和另一个方向哪个更好？','chat'],
 ['你觉得这个题目怎么样','chat'],
];
let checks=0;for(const [t,want] of cases){assert.equal(mode(t),want,t);checks++;}
assert.equal(looksLikeDraft('信息不够，先聊聊'),false,'"信息" is not a request to write a letter');checks++;
// 2026-11-09 home: the whole sentence decides. A question about what to do is answered first even when it mentions 简历/计划;
// only an explicit request to write something becomes a draft.
const home=[
 ['我投了几轮简历都没有面试，今天只有 25 分钟，我先做什么？','chat'],
 ['简历投了好几轮，一个面试都没有。今天就25分钟，从哪下手？','chat'],
 ['改了好几版简历还是没面试，今天半小时，先做哪一步','chat'],
 ['我的简历和求职计划都写好了，但没有回音，今天先干什么？','chat'],
 ['要不要重写简历？','chat'],
 ['今天只有半小时，两个项目的交付时间撞在一起，我先做什么？','chat'],
 ['比较这两个方向，先找出还缺哪些信息，不用写成文档。','chat'],
 ['帮我写一份简历初稿','draft'],
 ['请起草一封给导师的邮件','draft'],
 ['帮我写一份申请人机交互硕士的准备计划，我每周大约有10小时。','draft'],
 ['帮我把这段申请动机写清楚，先指出最需要补的事实。','draft'],
 ['给我列一个今天的安排','draft'],
 ['写一份求职计划','draft'],
];
for(const [t,want] of home){assert.equal(homeIntent(t),want,'home: '+t);checks++;}
// A self is suggested only when one clearly leads on the owner's own words (name, setting, confirmed goals, materials).
const selves=[{id:'job',name:'求职分身',idea:'找用户研究岗位'},{id:'lab',name:'申请分身',idea:'申请研究室'}];
const mats=[{selfId:'job',title:'投递记录',text:'投了12个岗位，0个面试邀请，简历未通过'},{selfId:'job',title:'简历',text:'项目二：可用性测试'},{selfId:'lab',title:'简历',text:'课程项目'}];
const hit=matchSelf('我投了几轮简历都没有面试，今天只有 25 分钟，我先做什么？',selves,mats,[]);
assert.equal(hit?.self.id,'job','the job self leads (简历 + 面试)');checks++;assert.ok(hit.words.includes('面试'),'says which words matched');checks++;
assert.equal(matchSelf('今天只有半小时，两个项目的交付时间撞在一起，我先做什么？',selves,mats,[]),null,'no clear match: no suggestion');checks++;

// 2026-11-11 English and Japanese interface: the same request in English or Japanese is read the same way as in Chinese.
const {looksLikeReview,looksLikeScript,looksLikeReviewAndScript,looksLikeDiagnose,looksLikeRevise,deliverKindOf,deliverPrefix,deliverRequest,DELIVER_PREFIX}=await import('../../components/poju/poju-api.ts');
const casesIntl=[
 ['Mock interview: the teacher follows up — what is the basis for your "30%"?','update'],
 ['My teacher said the method in section 2 is not clear','update'],
 ['Based on the revised research plan, write a 3-minute spoken script for the interview panel.','derive'],
 ['Help me prepare a self-introduction for the interview','derive'],
 ['Now I only have 5 hours a week','update'],
 ['Which is better, this direction or the other one?','chat'],
 ['What do you think of this topic','chat'],
 ['模擬面接で先生から質問：「30%」の根拠は何ですか？','update'],
 ['先生に第2節の方法がわかりにくいと言われました','update'],
 ['修正後の研究計画をもとに、面接官向けに3分間で話す原稿を書いてください。','derive'],
 ['面接用の自己紹介を準備してください','derive'],
 ['今は週5時間しかありません','update'],
 ['この方向ともう一つの方向、どちらがいいですか？','chat'],
 ['このテーマについてどう思う','chat'],
];
for(const [t,want] of casesIntl){assert.equal(mode(t),want,t);checks++;}
assert.equal(looksLikeDraft('Not enough information yet, let\'s talk first'),false,'en: talking first is not a request to write');checks++;
assert.equal(looksLikeDraft('情報が足りないので、まず話しましょう'),false,'ja: talking first is not a request to write');checks++;
const homeIntl=[
 ['I\'ve sent my resume out several rounds and got no interviews. I only have 25 minutes today. What should I do first?','chat'],
 ['Rewrote my resume several times and still no interviews, half an hour today, where do I start','chat'],
 ['Should I rewrite my resume?','chat'],
 ['Only half an hour today and two project deadlines collide. What should I do first?','chat'],
 ['Compare these two directions, first find what information is missing, no need to write a document.','chat'],
 ['What should I do first?','chat'],
 ['Help me write a first draft of my resume','draft'],
 ['Please draft an email to my advisor','draft'],
 ['Help me write a study plan, I have about 10 hours a week','draft'],
 ['Help me write a preparation plan for an HCI master\'s application. I have about 10 hours a week.','draft'],
 ['Help me rewrite this statement of purpose so it is clear; first point out which facts most need adding.','draft'],
 ['Make me a schedule for today','draft'],
 ['Write a job search plan','draft'],
 ['Can you write a cover letter for this job?','draft'],
 ['履歴書を何度か送りましたが、面接がひとつもありません。今日は25分しかありません。まず何をすればいいですか？','chat'],
 ['履歴書を書き直すべきですか？','chat'],
 ['今日は30分しかなく、2つのプロジェクトの締め切りが重なっています。まず何をすればいいですか？','chat'],
 ['この2つの方向を比べて、まず足りない情報を見つけてください。文書にしなくていいです。','chat'],
 ['まず何をすればいいですか？','chat'],
 ['研究計画の下書きを書いてください','draft'],
 ['履歴書の下書きを書いてください','draft'],
 ['指導教員へのメールを起草してください','draft'],
 ['HCIの修士課程に出願する準備計画を書いてください。週に10時間ほどあります。','draft'],
 ['今日の予定をリストにしてください','draft'],
 ['就職活動の計画を書いて','draft'],
];
for(const [t,want] of homeIntl){assert.equal(homeIntent(t),want,'home: '+t);checks++;}
// one request for a check and a spoken version; the one place to change; an explicit revision
for(const t of ['Check the argument in my plan for gaps and prepare a 3-minute spoken version.','計画の論証の穴をチェックして、3分間で話す原稿も準備してください。']){assert.ok(looksLikeReviewAndScript(t),'review + script: '+t);checks++;}
for(const [t,k] of [['Check the argument for weak points','review'],['Write a 2-minute talk I can say aloud','script'],['Write a one-page summary','document'],['根拠の弱点をチェックしてください','review'],['1分間で話す自己紹介の原稿','script']]){assert.equal(deliverKindOf(t),k,'kind: '+t);checks++;}
for(const t of ['Find the one place in this research plan that most needs changing (add the research plan first).','この研究計画で一番直すべき1か所を見つけてください（先に研究計画を追加してください）。']){assert.ok(looksLikeDiagnose(t),'diagnose: '+t);checks++;}
for(const t of ['Please revise the plan based on the review','レビューの指摘どおりに直してください']){assert.ok(looksLikeRevise(t),'revise: '+t);checks++;}
assert.ok(!looksLikeReview('Help me write a study plan, I have about 10 hours a week'),'a plain writing request is not a review');checks++;
// Chinese input is read exactly as before: English/Japanese rules never apply to it
for(const t of ['帮我写一份PPT大纲','我的Python学习计划，现在只有5小时']){assert.equal(homeIntent(t),homeIntent(t.replace(/[A-Za-z]+/g,'')) ,'zh with a Latin word: '+t);checks++;}
// The deliver prefix: the Chinese form is the server's text; English and Japanese have the same parts and are stripped too.
const dp={label:'准备计划',path:'先读在职项目',request:'控制在一页'};
assert.equal(deliverRequest('zh',dp),'请交付一份准备计划，按我选择的路径“先读在职项目”。补充要求：控制在一页。','zh text is the server\'s');checks++;
assert.equal(deliverRequest('zh',{label:'准备计划',decision:'暂缓'}),'请交付一份准备计划，按我的决定：暂缓。','zh decision');checks++;
for(const [lang,parts,rest] of [['zh',dp,'控制在一页。'],['en',{label:'Preparation plan',path:'Part-time program first',request:'keep it to one page'},'keep it to one page.'],['ja',{label:'準備計画',path:'在職プログラムを先に',request:'1ページに収める'},'1ページに収める。'],['en',{label:'Study plan v2.0',decision:'simplify'},''],['ja',{label:'準備計画'},''],['zh',{label:'准备计划'},'']]){
 const full=deliverRequest(lang,parts);assert.ok(full.startsWith(deliverPrefix(lang,parts)),lang+': prefix starts the text');checks++;
 assert.equal(full.replace(DELIVER_PREFIX,''),rest,lang+': only the owner\'s words remain: '+full);checks++;}
assert.equal('请交付一份对照表。补充要求：先列三条。'.replace(DELIVER_PREFIX,''),'先列三条。','the server\'s Chinese text is stripped as before');checks++;
// Self suggestion in English and Japanese: only when one self clearly leads on the owner's own words.
const selvesIntl=[{id:'job',name:'Job search self',idea:'Find a UX research role'},{id:'lab',name:'Application self',idea:'Apply to a research lab'}];
const matsIntl=[{selfId:'job',title:'Applications',text:'Sent 12 applications, 0 interview invitations, resume not shortlisted'},{selfId:'lab',title:'CV',text:'Course projects'}];
const hitEn=matchSelf('I sent my resume out several times and got no interviews, I only have 25 minutes today',selvesIntl,matsIntl,[]);
assert.equal(hitEn?.self.id,'job','en: the job self leads (resume + interviews)');checks++;assert.ok(hitEn.words.includes('resume'),'en: says which words matched');checks++;
assert.equal(matchSelf('Two project deadlines collide today, what first?',selvesIntl,matsIntl,[]),null,'en: no clear match');checks++;
const selvesJa=[{id:'job',name:'就活の分身',idea:'UXリサーチの職を探す'},{id:'lab',name:'出願の分身',idea:'研究室に出願する'}];
const matsJa=[{selfId:'job',title:'応募記録',text:'12社に応募、面接の案内は0件、履歴書で落ちた'},{selfId:'lab',title:'履歴',text:'授業のプロジェクト'}];
const hitJa=matchSelf('履歴書を何度か送りましたが面接がありません。今日は25分しかありません。',selvesJa,matsJa,[]);
assert.equal(hitJa?.self.id,'job','ja: the job self leads (履歴書 + 面接)');checks++;assert.ok(hitJa.words.includes('面接'),'ja: says which words matched');checks++;
assert.equal(matchSelf('今日は2つのプロジェクトの締め切りが重なっています。',selvesJa,matsJa,[]),null,'ja: no clear match');checks++;
console.log(JSON.stringify({passed:true,checks,scope:'composer and home intent rules (Chinese, English, Japanese), deliver prefix, self suggestion (deterministic, no call)'}));
