// 破局AI time-capacity helpers (pure, no call): stated total, fixed commitments, scaled-down and missing commitments.
// Cases come from the 2026-11-07 live run, where a weekly plan named no hours and dropped "周末固定2小时做访谈".
import {statedWeeklyHours,fixedCommitments,changedCommitments,missingCommitments,hasSchedule} from '../../components/poju/poju-sections.ts';
let n=0;const ok=(v,m)=>{n++;if(!v)throw Error('FAIL '+m);},eq=(a,b,m)=>ok(JSON.stringify(a)===JSON.stringify(b),m+' got '+JSON.stringify(a));
const said=['【合成测试】帮我检查这份研究计划的论证。我每周能投入10小时，其中周末固定2小时做访谈。','实习延长了，现在每周只有5小时。'];
eq(statedWeeklyHours(said.join('\n')),5,'latest total');
const fx=fixedCommitments(said);eq(fx.map(f=>[f.key,f.hours,f.phrase]),[['周末固定',2,'周末固定2小时做访谈']],'fixed commitment, phrased without "其中" and with its use');
eq(fixedCommitments(['每天必须1小时。']).map(f=>f.phrase),['每天必须1小时'],'no use stated, none added');
// live run 2, case 1: a weekday plan without hours and without the weekend commitment
const live='## 3. 每周时间安排\n\n可先按一周安排推进：周一确定研究问题与访谈提纲；周二到周四访谈与整理记录；周五初步归纳主题。';
ok(hasSchedule(live),'a weekday plan counts as a schedule even without hours');
eq(missingCommitments(fx,live).map(f=>f.key),['周末固定'],'weekend commitment reported missing');
// stated in other words with the same hours: not missing
ok(!missingCommitments(fx,'周末访谈2小时，其余3小时整理。').length,'周末…2小时 counts as present');
ok(!missingCommitments(fx,'周末固定2小时做访谈；其余3小时写作。').length,'verbatim is present');
// present but scaled: reported as changed, not missing
const scaled='周末固定1小时做访谈；其余4小时。';eq(changedCommitments(fx,scaled).map(c=>c.hours),[1],'scaled down is reported');ok(!missingCommitments(fx,scaled).length,'scaled is not also missing');
// live run 3, case 1: the model invented "每周预留2小时" although the owner said 10; the card must show the mismatch
const run3='## 3. 每周时间安排\n\n每周总时间先按你现有可投入时间填写。若暂时还没定，可先用“每周预留2小时”作为草案占位。安排示例：周一30分钟整理文献，周三45分钟设计访谈提纲，周五45分钟回顾访谈记录，周末固定2小时做访谈或整理材料。';
eq(statedWeeklyHours(run3),2,'draft total read as 2, so the card shows 2 vs the stated 10');eq(statedWeeklyHours(said[0]),10,'owner said 10');
ok(!missingCommitments(fx,run3).length,'weekend commitment present in run 3');
ok(!hasSchedule('## 1. 核心主张\n\n减少打断可能提升效率。'),'no schedule, no card');
// English and Japanese pages (2026-11-11): the weekly total and whether a draft has a schedule
eq(statedWeeklyHours('I have about 12 hours a week for this.'),12,'en: N hours a week');
eq(statedWeeklyHours('Now only 5 hrs per week. Earlier I said 10 hours a week.'),10,'en: the latest statement wins');
eq(statedWeeklyHours('Each week I can give it 6 hours.'),6,'en: each week … N hours');
eq(statedWeeklyHours('週に10時間くらい使えます。'),10,'ja: 週に N 時間');
eq(statedWeeklyHours('毎週 4 時間しかありません。'),4,'ja: 毎週 N 時間');
eq(statedWeeklyHours('It took 3 hours yesterday.'),null,'en: hours without a week is not a weekly total');
ok(hasSchedule('Monday: 2 hours of interviews')&&hasSchedule('月曜：2時間')&&!hasSchedule('## 1. Main point\n\nFewer interruptions may help.'),'en/ja schedules recognised');
console.log(JSON.stringify({passed:true,checks:n,realProviderCalls:0,scope:'capacity helpers: total, fixed, scaled, missing (cases from the 2026-11-07 live run); weekly total and schedule in English and Japanese'}));
